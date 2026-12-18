"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Building2, ChevronDown, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useAuth } from "../components/AuthProvider";
import { useToast } from "../src/components/ui/ToastProvider";
import type { UserRole } from "../src/types/domain";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least six characters."),
  role: z.enum(["head-of-stores", "department-user", "director-finance", "internal-audit"]),
});
type LoginValues = z.infer<typeof loginSchema>;
const roles: { value: UserRole; label: string }[] = [
  { value: "department-user", label: "Requesting Unit" },
  { value: "head-of-stores", label: "Head of Stores" },
  { value: "director-finance", label: "Finance Director" },
  { value: "internal-audit", label: "Auditor" },
];

export function LoginForm() {
  const router = useRouter();
  const { signIn } = useAuth();
  const { showToast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", role: "head-of-stores" },
  });
  const onSubmit = (values: LoginValues) => {
    signIn(values.role);
    showToast("sign-in successful.");
    router.replace("/dashboard");
  };

  return <form className="login-form login-form-phase" onSubmit={handleSubmit(onSubmit)} noValidate>
    <div className="form-field login-form-field"><label htmlFor="login-email">Email address</label><div className="login-input-shell"><Mail size={18} aria-hidden="true" /><input id="login-email" type="email" autoComplete="username" placeholder="name@htu.edu.gh" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "login-email-error" : undefined} {...register("email")} /></div>{errors.email && <span className="field-error" id="login-email-error" role="alert">{errors.email.message}</span>}</div>
    <div className="form-field login-form-field"><label htmlFor="login-password">Password</label><div className="login-input-shell"><LockKeyhole size={18} aria-hidden="true" /><input id="login-password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "login-password-error" : undefined} {...register("password")} /><button className="login-password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></div>{errors.password && <span className="field-error" id="login-password-error" role="alert">{errors.password.message}</span>}</div>
    <div className="form-field login-form-field"><label htmlFor="demo-role">Role</label><div className="login-select-shell"><Building2 size={18} aria-hidden="true" /><select id="demo-role" aria-invalid={Boolean(errors.role)} {...register("role")}>{roles.map((role) => <option value={role.value} key={role.value}>{role.label}</option>)}</select><ChevronDown size={17} aria-hidden="true" /></div>{errors.role && <span className="field-error" role="alert">{errors.role.message}</span>}</div>
    <button className="primary-action login-phase-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? "Signing in..." : "Sign In"}</button>
  </form>;
}
