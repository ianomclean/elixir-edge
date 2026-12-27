Add a "War decks today" column to the clan table (`apps/web/src/components/clan/ClanTable.tsx`).

- It is the last column.
- Each member gets a new field `warDecksToday: number | null`: how many of their 4 war decks they have used today.
- Show it as "3 of 4", and as "0 of 4" when they have used none.
- `null` means there is no figure for that member. Show "Not known".

Nothing else about the table changes. Update its tests.
