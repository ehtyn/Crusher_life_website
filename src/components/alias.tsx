export function Alias({ aliasSku, aliasName }: { aliasSku: string | null; aliasName: string | null }) {
  if (!aliasSku) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-sm" data-testid="alias-sku">
      <span className="tag text-cobalt-bright">Your no.</span>
      <span className="mono text-ice">{aliasSku}</span>
      {aliasName && <span className="text-ice-dim">{aliasName}</span>}
    </p>
  );
}
