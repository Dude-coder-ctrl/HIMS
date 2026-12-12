export default function Home() {
  return (
    <main className="login-shell">
      <div className="login-card">
        <section className="brand-panel" aria-label="HO Technical University">
          <div className="welcome-copy"><h1>Welcome to HIMS</h1></div>
          <div className="brand-orbs" aria-hidden="true"><span /><span /><span /></div>
        </section>

        <section className="form-panel" aria-labelledby="welcome-title">
          <div className="mobile-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-logo" src="/htu-logo.png" alt="HO Technical University" />
            <div className="brand-wordmark"><strong>HIMS</strong></div>
          </div>
          <div className="form-content">
            <h2 id="welcome-title">Sign in</h2>
            <form className="login-form">
              <label htmlFor="username">Username</label>
              <div className="input-wrap"><span className="field-icon user-icon" aria-hidden="true" /><input id="username" name="username" autoComplete="username" placeholder="Your username" required /></div>
              <label htmlFor="password">Password</label>
              <div className="input-wrap"><span className="field-icon lock-icon" aria-hidden="true" /><input id="password" name="password" type="password" autoComplete="current-password" placeholder="Password" required /><span className="show-label">SHOW</span></div>
              <div className="form-options">
                <label className="remember-option"><input type="checkbox" name="remember" /> <span>Remember me</span></label>
                <a href="#forgot-password">Forgot password?</a>
              </div>
              <button className="primary-action" type="submit">Sign in</button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
