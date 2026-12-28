import Image from "next/image";
import { LoginForm } from "./login-form";

export default function Home() {
  return <main className="login-shell">
    <div className="login-card phase-login-card">
      <section className="brand-panel phase-brand-panel login-brand-panel" aria-label="Ho Technical University">
        <div className="login-brand-mark"><Image className="login-htu-emblem" src="/htu-logo.png" width={68} height={68} alt="Ho Technical University emblem" priority /></div>
        <div className="welcome-copy"><span className="phase-login-kicker">Ho Technical University</span><h1>Welcome to HTU IMS</h1><h2>Ho Technical University Inventory Management System</h2><p>Manage university inventory, track stock movement and support responsible use of resources across campus.</p></div>
        <div className="login-brand-footer">HO TECHNICAL UNIVERSITY <span aria-hidden="true">•</span> INVENTORY MANAGEMENT SYSTEM</div>
      </section>
      <section className="form-panel phase-login-panel" aria-labelledby="login-title">
        <div className="form-content phase-login-content"><p className="phase-form-kicker">Secure access</p><h2 id="login-title">Sign In</h2><p className="phase-login-intro">Use your account details to continue to HTU IMS.</p><LoginForm /></div>
      </section>
    </div>
  </main>;
}
