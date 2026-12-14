# Test fixture

Hand-written sample data in the shape of Scryfall's bulk files, used by tests and by
`npm run cards:seed:local` when Scryfall can't be reached. It is **not** real Scryfall data:
the IDs are made up, card text was typed from memory and may not match the current Oracle
text, and the ruling texts are placeholders. Use `npm run cards:sync:local` for real data.
