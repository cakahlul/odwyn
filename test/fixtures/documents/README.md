Small document reader fixtures. `report.*` contain a heading, Unicode text and an Apples/42 table, generated with officeparser 8.9.1. PDF fixtures use a minimal one-page Helvetica document; `empty.pdf` has no readable text. RTF is plain test markup.

`oversized.docx` replaces `word/document.xml` with 33 MB of spaces to verify that compressed uploads cannot bypass the decompressed-size limit.

`legacy.doc` is `__tests__/data/test01.doc` from https://github.com/morungos/node-word-extractor/tree/develop, used under the accompanying `WORD-EXTRACTOR-LICENSE` (MIT). It exercises legacy Word text and Unicode.
