import { useState, type ReactNode } from "react";

interface Props {
  title: string;
  children: ReactNode;
  className?: string;
  defaultCollapsed?: boolean;
  actions?: ReactNode;
}

export function CollapsibleSection({
  title,
  children,
  className = "",
  defaultCollapsed = false,
  actions,
}: Props) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <section
      className={`collapsible-section ${collapsed ? "is-collapsed" : ""} ${className}`}
    >
      <div className="panel-head collapsible-head">
        <strong>{title}</strong>
        <div className="collapsible-actions">
          {actions}
          <button
            type="button"
            className="btn ghost small collapse-btn"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? "+" : "−"}
          </button>
        </div>
      </div>
      {!collapsed && <div className="collapsible-body">{children}</div>}
    </section>
  );
}
