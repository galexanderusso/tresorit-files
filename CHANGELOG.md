# Changes

What changed in each published version, newest first. Every version is on the Releases page of this project,
with its installer and that installer's SHA-256 fingerprint. The full description of each version is in
[connector/README.md](connector/README.md), the README inside the bundle.

After every update the self-check has to pass once more on each Mac before the connector changes anything.

## 1.5.2 (13 December 2026)

One repair in the search index.

- Two copies of the connector that read the same document at about the same time (most often at the first sync,
  and most often a scan) could leave the stored text of one reading beside the record of the other, with the
  other's length. A copy now keeps its record only beside its own text.
- What earlier versions left behind is mended by itself after the update: once, every stored text is compared
  with its record. A document whose text does not match is read again; one opened with a password keeps its text,
  and its record is made to match it. Each record now also notes the size of its stored text.
- Tests: a new suite, `test19`.

## 1.5.1 (2 December 2026)

A new icon and small corrections of wording. Nothing changes in what the connector does with files, and no
document is read again after the update.

- A new icon: a folder in white outline with a gold padlock, on a deep purple tile.
- While the connector waits for your yes to the list of folders not to index, a search that meets scanned PDFs
  says that nothing is recognised during that wait, and that the self-check asks for the yes at its end. Before,
  it said that their text was being recognised in the background.
- The warning about a copy of the connector of another version gives the likelier remedy first: quit Claude
  completely and start it again. Only if the warning stays is an older extension the cause.
- The README inside the bundle: what was added and repaired before 1.5.0 stands in one section, "In more
  detail", under headings by subject.
- Tests: a check in the tests of 1.5.0 wrote two lines into the access log of a connector in real use on the
  same Mac at every run of the tests. Nothing else was touched. The tests now give every copy of the connector
  they start a home folder of its own, and `tools/check.mjs` looks at the end of a run that no test wrote into
  that log.

## 1.5.0 (25 November 2026)

The first published version.

- Inside, the program is made of smaller parts in place of one long file.
- Repairs to the search index when several Claude windows work at once, and to files that could not be read for
  a passing reason.
- A window on the Mac before a whole folder is copied out of Tresorit, with "Do not copy" as the default.
- A word that a document splits at the end of a line is found as the whole word.
- A safeguard for the folders that must not be indexed: on a first start nothing is read into the search index
  until you have confirmed that list on the Mac, and a folder that drops off the list stays out until you
  confirm again. The program itself names no folder.
- Nothing new inside Tresorit can be given a name that Tresorit does not sync, or that the connector would hide
  from its lists; system files are recognised whatever the capitals of their names.
