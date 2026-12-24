import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "GroupRide · Carpool planning",
  description: "Organize drivers, pickups, and carpool assignments for your group.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        <header className="site-header">
          <div className="header-inner" id="site-navigation">
            {/* Reload the document so returning home drops private trip state. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="brand" href="/">
              <span className="brand-mark" aria-hidden="true"><span /><span /></span>
              GroupRide
            </a>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
