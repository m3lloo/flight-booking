import { CaretLeft, CaretRight } from "@phosphor-icons/react";

interface Props {
  page: number;
  pages: number;
  perPage: number;
  total: number;
  noun: string;
  onPage: (n: number) => void;
}

export function Pager({ page, pages, perPage, total, noun, onPage }: Props) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label={`Pages of ${noun}`}>
      <p className="muted num" aria-live="polite">
        Showing {(page - 1) * perPage + 1} to {Math.min(page * perPage, total)} of {total} {noun}
      </p>
      <div className="pager-controls">
        <button type="button" className="pager-btn" onClick={() => onPage(page - 1)} disabled={page === 1} aria-label="Previous page">
          <CaretLeft size={16} weight="bold" aria-hidden="true" />
        </button>
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" className="pager-btn num" aria-current={n === page ? "page" : undefined} aria-label={`Page ${n}`} onClick={() => onPage(n)}>
            {n}
          </button>
        ))}
        <button type="button" className="pager-btn" onClick={() => onPage(page + 1)} disabled={page === pages} aria-label="Next page">
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
