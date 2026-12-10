interface Props {
  className?: string;
}

export function BrandMark({ className = "" }: Props) {
  return (
    <img
      src="/skins/re/brand/royal-enfield-wordmark.png"
      alt="Royal Enfield"
      className={`re-brand-mark shrink-0 ${className}`.trim()}
    />
  );
}
