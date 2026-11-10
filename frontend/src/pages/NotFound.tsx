import { LinkButton, PageHead, useTitle } from "../components/ui";

export default function NotFound() {
  useTitle("Page not found");
  return (
    <div className="container page narrow">
      <PageHead title="That page has not been booked." lead="The link may be old, or mistyped." />
      <LinkButton to="/">Back to start</LinkButton>
    </div>
  );
}
