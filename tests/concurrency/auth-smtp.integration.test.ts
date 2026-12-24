import { once } from "node:events";
import { createServer } from "node:net";
import { createServer as createTlsServer, getCACertificates, setDefaultCACertificates } from "node:tls";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { smtpTransport } from "../../src/auth/mail.ts";
import type { EnabledAuthConfig } from "../../src/auth/config.ts";

function config(port:number,secure:boolean): EnabledAuthConfig {
  return { origin:"http://127.0.0.1:3000",secure:false,cookieName:"test",mode:"smtp",
    otpKey:randomBytes(32),rateKey:randomBytes(32),otpVersion:"1",rateVersion:"1",
    smtp:{host:"127.0.0.1",port,secure,from:"sender@example.test",user:"fictional",password:"fixture-only"} };
}
const mail={recipient:"recipient@example.test",code:"123456",label:"test",issuedAt:new Date(0).toISOString()};

test("AUTH-20: a silent SMTP peer times out before any credentials are sent", async () => {
  let bytes = 0;
  const server = createServer(socket => {
    socket.on("data", chunk => { bytes += chunk.length; });
  });
  await once(server.listen(0,"127.0.0.1"),"listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Invalid fixture socket.");
    await expect(smtpTransport(config(address.port,false))(mail)).rejects.toMatchObject({code:"ETIMEDOUT"});
    expect(bytes).toBe(0);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test("AUTH-22: SMTP rejects a server that omits STARTTLS before sending credentials", async () => {
  const commands:string[]=[];
  const server=createServer(socket=>{
    socket.write("220 localhost SMTP\r\n");
    socket.on("data",chunk=>{
      const command=chunk.toString().trim();
      commands.push(command.split(" ")[0]);
      if(command.startsWith("EHLO")) socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
      else socket.write("500 TLS required\r\n");
    });
  });
  await once(server.listen(0,"127.0.0.1"),"listening");
  try {
    const address=server.address();
    if(!address || typeof address==="string") throw new Error("Invalid fixture socket.");
    await expect(smtpTransport(config(address.port,false))(mail)).rejects.toThrow();
    expect(commands).toContain("EHLO");
    expect(commands).not.toContain("AUTH");
    expect(commands).not.toContain("MAIL");
  } finally { await new Promise<void>(resolve=>server.close(()=>resolve())); }
});

test("AUTH-22: SMTP rejects an untrusted implicit TLS certificate", async () => {
  const dir=await mkdtemp(path.join(tmpdir(),"groupride-smtp-test-"));
  try {
    const key=path.join(dir,"key.pem"),cert=path.join(dir,"cert.pem");
    execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout",key,"-out",cert,"-days","1","-subj","/CN=localhost"],{stdio:"ignore"});
    let accepted=false;
    const server=createTlsServer({key:await readFile(key),cert:await readFile(cert)},socket=>{accepted=true;socket.end();});
    server.on("tlsClientError",()=>{});
    await once(server.listen(0,"127.0.0.1"),"listening");
    try {
      const address=server.address();
      if(!address || typeof address==="string") throw new Error("Invalid fixture socket.");
      await expect(smtpTransport(config(address.port,true))(mail)).rejects.toThrow();
      expect(accepted).toBe(false);
    } finally { await new Promise<void>(resolve=>server.close(()=>resolve())); }
  } finally { await rm(dir,{recursive:true,force:true}); }
});


test.each([
  { advertise: false, acceptAuth: false },
  { advertise: true, acceptAuth: false },
  { advertise: true, acceptAuth: true },
])("AUTH-22: trusted SMTP requires successful login (advertise=$advertise, accept=$acceptAuth)", async ({advertise,acceptAuth}) => {
  const dir = await mkdtemp(path.join(tmpdir(),"groupride-smtp-auth-"));
  const originalCAs = getCACertificates("default");
  try {
    const key = path.join(dir,"key.pem"), cert = path.join(dir,"cert.pem"), conf = path.join(dir,"openssl.cnf");
    await writeFile(conf,"[req]\ndistinguished_name=dn\nx509_extensions=extensions\nprompt=no\n[dn]\nCN=localhost\n[extensions]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\n");
    execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout",key,"-out",cert,"-days","1","-config",conf],{stdio:"ignore"});
    const certificate = await readFile(cert,"utf8");
    setDefaultCACertificates([...originalCAs,certificate]);
    const commands: string[] = [];
    let delivered = false;
    const server = createTlsServer({key:await readFile(key),cert:certificate},socket=>{
      socket.setEncoding("utf8");
      socket.write("220 localhost SMTP\r\n");
      let buffer = "";
      let data = false;
      socket.on("data",chunk=>{
        buffer += chunk;
        let end: number;
        while ((end=buffer.indexOf("\r\n")) >= 0) {
          const line=buffer.slice(0,end);
          buffer=buffer.slice(end+2);
          if(data) {
            if(line === ".") { data=false; delivered=true; socket.write("250 queued\r\n"); }
            continue;
          }
          const command=line.split(" ")[0];
          commands.push(command);
          if(command === "EHLO") socket.write(advertise ? "250-localhost\r\n250 AUTH PLAIN\r\n" : "250 localhost\r\n");
          else if(command === "AUTH") socket.write(acceptAuth ? "235 authenticated\r\n" : "535 authentication rejected\r\n");
          // Deliberately permissive mail submission: removing forceAuth would
          // deliver mail in the no-AUTH case, so the negative check catches it.
          else if(command === "MAIL" || command === "RCPT") socket.write("250 OK\r\n");
          else if(command === "DATA") { data=true; socket.write("354 end with dot\r\n"); }
          else if(command === "QUIT") socket.end("221 goodbye\r\n");
          else socket.write("500 unsupported\r\n");
        }
      });
    });
    server.on("tlsClientError",()=>{});
    await once(server.listen(0,"127.0.0.1"),"listening");
    try {
      const address=server.address();
      if(!address || typeof address==="string") throw new Error("Invalid fixture socket.");
      const delivery=smtpTransport(config(address.port,true))(mail);
      if(acceptAuth) await delivery;
      else await expect(delivery).rejects.toThrow();
      expect(commands).toContain("EHLO");
      expect(commands).toContain("AUTH");
      if(acceptAuth) expect(commands.indexOf("AUTH")).toBeLessThan(commands.indexOf("MAIL"));
      else expect(commands).not.toContain("MAIL");
      expect(delivered).toBe(acceptAuth);
    } finally { await new Promise<void>(resolve=>server.close(()=>resolve())); }
  } finally {
    setDefaultCACertificates(originalCAs);
    await rm(dir,{recursive:true,force:true});
  }
});
