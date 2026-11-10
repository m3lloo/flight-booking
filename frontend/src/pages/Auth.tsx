import { useId, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { AnimatedLink, Button, Field, Notice, PageHead, useTitle } from "../components/ui";

export default function Auth({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  useTitle(signup ? "Create an account" : "Sign in");
  const { user, ready, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const uid = useId();
  const [v, setV] = useState({ name: "", email: "", password: "", confirm: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (ready && user) return <Navigate to="/account" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) local.email = "Enter a valid email address";
    if (signup && v.password.length < 8) local.password = "Use at least 8 characters";
    if (signup && v.confirm !== v.password) local.confirm = "Passwords do not match";
    if (!signup && !v.password) local.password = "Enter your password";
    setFields(local);
    setError(null);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      if (signup) await signUp(v.name.trim(), v.email.trim(), v.password);
      else await signIn(v.email.trim(), v.password);
      navigate("/account", { replace: true });
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setFields(apiErr?.fields ?? {});
      setError(apiErr?.message ?? "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="container page narrow">
      <PageHead
        title={signup ? "Create an account" : "Welcome back"}
        lead={signup ? "Save your details so booking takes a moment." : "Sign in to book with your details filled in."}
      />
      <form className="stock guest-form" onSubmit={submit} noValidate>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {signup ? (
          <Field id={`${uid}-name`} label="Name" error={fields.name}>
            {(a) => <input {...a} type="text" autoComplete="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}
          </Field>
        ) : null}
        <Field id={`${uid}-email`} label="Email" error={fields.email}>
          {(a) => <input {...a} type="email" autoComplete="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />}
        </Field>
        <Field id={`${uid}-pw`} label="Password" error={fields.password}>
          {(a) => (
            <input
              {...a}
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              value={v.password}
              onChange={(e) => setV({ ...v, password: e.target.value })}
            />
          )}
        </Field>
        {signup ? (
          <Field id={`${uid}-confirm`} label="Confirm password" error={fields.confirm}>
            {(a) => <input {...a} type="password" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} />}
          </Field>
        ) : null}
        <Button type="submit" busy={busy}>
          {signup ? "Create account" : "Sign in"}
        </Button>
        <p className="muted form-alt">
          {signup ? "Already have an account? " : "New to Pasaje? "}
          <AnimatedLink to={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create an account"}</AnimatedLink>
        </p>
      </form>
    </div>
  );
}
