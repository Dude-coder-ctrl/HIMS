"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useAuth } from "../components/AuthProvider";
import { FormField } from "../src/components/ui/FormField";
import { useToast } from "../src/components/ui/ToastProvider";
import type { UserRole } from "../src/types/domain";

const loginSchema = z.object({
  email: z.string().email("Enter a valid university email address."),
  password: z.string().min(6, "Password must be at least six characters."),
  role: z.enum(["storekeeper", "department-user", "hod", "finance", "director-finance", "internal-audit"]),
});
type LoginValues = z.infer<typeof loginSchema>;
const roles: { value: UserRole; label: string }[] = [
  { value: "storekeeper", label: "Storekeeper" },
  { value: "department-user", label: "Department User" },
  { value: "hod", label: "Head of Department" },
  { value: "finance", label: "Finance" },
  { value: "director-finance", label: "Director of Finance" },
  { value: "internal-audit", label: "Internal Audit" },
];

export function LoginForm() {
  const router = useRouter();
  const { signIn } = useAuth();
  const { showToast } = useToast();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", role: "storekeeper" },
  });
  const onSubmit = (values: LoginValues) => {
    signIn(values.role);
    showToast("Demo sign-in successful.");
    router.replace("/dashboard");
  };

  return <form className="login-form login-form-phase" onSubmit={handleSubmit(onSubmit)} noValidate>
    <FormField label="University email" id="login-email" type="email" autoComplete="username" placeholder="name@htu.edu.gh" {...register("email")} error={errors.email?.message} />
    <FormField label="Password" id="login-password" type="password" autoComplete="current-password" placeholder="Enter your password" {...register("password")} error={errors.password?.message} />
    <div className="form-field"><label htmlFor="demo-role">Demo role</label><select id="demo-role" {...register("role")}>{roles.map((role) => <option value={role.value} key={role.value}>{role.label}</option>)}</select></div>
    <button className="primary-action login-phase-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? "Signing in..." : "Continue to workspace"}</button>
    <p className="demo-note-phase">Demo access only. Any valid email and password of at least six characters will open the selected role workspace.</p>
  </form>;
}
