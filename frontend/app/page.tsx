import Image from "next/image";
import { LoginForm } from "./login-form";

export default function Home() {
  return <main className="login-shell">
    <div className="login-card phase-login-card">
      <section className="brand-panel phase-brand-panel" aria-label="HO Technical University">
        <Image className="phase-seal-watermark" src="/htu-logo.png" width={220} height={220} alt="" priority />
        <div className="welcome-copy"><span className="phase-login-kicker">HO TECHNICAL UNIVERSITY</span><h1>Welcome to HIMS</h1><p>University stores and inventory, clearly managed.</p></div>
        <div className="brand-orbs" aria-hidden="true"><span /><span /><span /></div>
      </section>
      <section className="form-panel phase-login-panel" aria-labelledby="login-title">
        <div className="form-content phase-login-content"><p className="phase-form-kicker">DEMO ACCESS</p><h2 id="login-title">Sign in</h2><p className="phase-login-intro">Choose a role to preview its workspace.</p><LoginForm /></div>
      </section>
    </div>
  </main>;
}
