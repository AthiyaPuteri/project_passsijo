/**
 * The authors of the version on screen: name, who they are (type and role in words), organization and the conflict statement they gave. Plain text only. The list is the server's; none is added.
 * @param {{ authors: ReturnType<typeof import('./researchModel.js').describeResearchDocument>['selected']['authors'] }} props
 */
export function ResearchAuthors({ authors }) {
  if (authors.length === 0) return <p className="text-body text-ink-2">Penulis belum dicantumkan untuk versi ini.</p>;
  return (
    <ul aria-label="Penulis" className="flex flex-col gap-4">
      {authors.map((author) => (
        <li key={author.id} className="min-w-0">
          <p className="text-body font-bold text-ink [overflow-wrap:anywhere]">{author.name}</p>
          <p className="text-label text-ink-2 [overflow-wrap:anywhere]">{[author.roleLabel, author.typeLabel, author.organization].filter(Boolean).join(', ')}</p>
          {author.conflictDisclosure ? <p className="mt-1 text-caption text-ink-2 [overflow-wrap:anywhere]">Kepentingan penulis: {author.conflictDisclosure}</p> : null}
        </li>
      ))}
    </ul>
  );
}
