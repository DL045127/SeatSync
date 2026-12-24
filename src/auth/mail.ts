import nodemailer from "nodemailer";
import { unlinkSync } from "node:fs";
import { mkdir, lstat, writeFile, unlink, readdir } from "node:fs/promises";
import path from "node:path";
import { defaultRootDir } from "../locations/master-key.ts";
import type { EnabledAuthConfig } from "./config.ts";

export interface CodeMail { recipient: string; code: string; label: string; issuedAt: string }
export type MailTransport = (message: CodeMail) => Promise<void>;

export function smtpTransport(config: EnabledAuthConfig): MailTransport {
  const smtp = config.smtp;
  if (!smtp) throw new Error("SMTP is not configured.");
  return async message => {
    const transport = nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure, requireTLS: !smtp.secure,
      pool: true, maxConnections: 1, maxMessages: 1, maxRequeues: 0,
      auth: { user: smtp.user, pass: smtp.password },
      forceAuth: true,
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
      connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 15_000, dnsTimeout: 5_000,
      logger: false, debug: false,
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        transport.sendMail({
          from: smtp.from, to: message.recipient, subject: "GroupRide sign-in code",
          text: `Your GroupRide code is ${message.code}. Request ${message.label}, issued ${message.issuedAt}. Valid for 10 minutes.`,
        }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Mail deadline exceeded.")), 15_000); }),
      ]);
    } finally {
      clearTimeout(timer);
      transport.close({ force: true });
    }
  };
}

const localMailFiles = new Set<string>();
let cleanupRegistered = false;

// The local fixture mailbox lives outside Git and is readable only by the
// owner of the process. Tests inject a counting transport instead.
async function fixtureDirectory() {
  const root = defaultRootDir();
  const dir = path.join(/* turbopackIgnore: true */ root, process.env.GROUPRIDE_USE_TEST_DATABASE === "1" ? "test-auth-mail" : "demo-auth-mail");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0
    || (process.getuid && info.uid !== process.getuid())) throw new Error("Unsafe local fixture mailbox.");
  return dir;
}

export async function clearFixtureMail() {
  const dir = await fixtureDirectory();
  for (const name of await readdir(dir)) {
    if (/^[0-9a-f]{8}\.json$/.test(name)) await unlink(path.join(dir, name));
  }
}
export async function localFixtureTransport(message: CodeMail): Promise<void> {
  const domain = message.recipient.split("@")[1];
  if (!domain?.endsWith(".test") && !["example.com", "example.net", "example.org"].includes(domain)) {
    throw new Error("Fixture recipient must be fictional.");
  }
  const dir = await fixtureDirectory();
  const file = path.join(dir, `${message.label}.json`);
  await writeFile(file, JSON.stringify(message), { flag: "wx", mode: 0o600 });
  localMailFiles.add(file);
  if (!cleanupRegistered) {
    cleanupRegistered = true;
    process.once("exit", () => { for (const name of localMailFiles) { try { unlinkSync(name); } catch { /* next startup purges leftovers */ } } });
  }
  const timer = setTimeout(() => { localMailFiles.delete(file); void unlink(file).catch(() => {}); }, 600_000);
  timer.unref();
}
export function mailTransport(config: EnabledAuthConfig): MailTransport {
  return config.mode === "fixture" ? localFixtureTransport : smtpTransport(config);
}
