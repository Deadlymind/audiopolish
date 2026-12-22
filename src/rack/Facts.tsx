import { Fragment } from "react";

/** Facts in a row, such as "1.1 MB, 44.1 kHz, Mono". Each stands by itself, so that Arabic does not mix up their numbers and units. */
export function Facts({ of }: { of: readonly string[] }) {
  return of.map((fact, index) => (
    <Fragment key={fact}>
      {index > 0 && ", "}
      <bdi>{fact}</bdi>
    </Fragment>
  ));
}
