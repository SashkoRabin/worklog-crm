import type { ReactNode } from "react";

type PageStateProps = {
  kind: "loading" | "error" | "empty";
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
};

export function PageState({ kind, title, description, action, icon, className = "" }: PageStateProps) {
  return (
    <section className={`card data-state-card ${kind === "error" ? "data-state-error" : ""} ${className}`} aria-live="polite" role={kind === "error" ? "alert" : "status"}>
      {icon}
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action}
    </section>
  );
}
