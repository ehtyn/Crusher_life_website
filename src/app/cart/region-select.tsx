"use client";

import type { ChangeEvent } from "react";

/** Region picker. On change it submits the enclosing form through the button marked data-recalc (updateCartDetails). */
export function RegionSelect({ defaultValue, groups }: { defaultValue: string; groups: { label: string; options: { code: string; label: string }[] }[] }) {
  function onChange(e: ChangeEvent<HTMLSelectElement>) {
    const form = e.currentTarget.form;
    const button = form?.querySelector<HTMLButtonElement>("button[data-recalc]");
    if (form && button) form.requestSubmit(button);
  }
  return (
    <select name="region" id="cart-region" className="select" data-testid="region-select" defaultValue={defaultValue} onChange={onChange}>
      <option value="">Select region</option>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.options.map((o) => (
            <option key={o.code} value={o.code}>{o.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
