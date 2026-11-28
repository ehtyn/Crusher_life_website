/** One header per page: small index tag, the h1, a hairline. */
export function PageHead({ index, tag, title, children }: { index: string; tag: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="pb-8 md:pb-12">
      <p className="tag">
        <span className="text-cobalt-bright">{index}</span> / {tag}
      </p>
      <h1 className="heading mt-4 max-w-4xl">{title}</h1>
      {children}
      <div className="rule mt-8 md:mt-12" />
    </header>
  );
}
