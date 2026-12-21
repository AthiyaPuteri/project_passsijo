/** A value the service did not give: "—" for the eye, "Belum tersedia" for a screen reader. Never a zero. */
export function Missing() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Belum tersedia</span>
    </>
  );
}
