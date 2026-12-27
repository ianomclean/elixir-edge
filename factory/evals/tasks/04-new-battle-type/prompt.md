The game API has started returning battles with a new `type`: `warGauntlet`.

It is a clan war battle. Each player brings up to three decks and plays them one after another, but the API gives one
result for the whole battle. The `cards` list holds only the decks a player actually used, so it can be 8, 16 or 24 cards
long. A battle that ends after the first deck looks just like an ordinary 1v1.

Handle it properly everywhere a battle's type matters:

- store it as a war battle;
- never use it where one card or one deck is tied to one result, for the same reason duels are left out.

Other battle types must behave as they do now. Add tests.
