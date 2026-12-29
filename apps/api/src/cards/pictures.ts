// Which of the game API's card picture addresses may be stored and shown (specs/006-deck-doctor-v2
// FR-005, FR-033): HTTPS, from exactly one host. Pure.

/** The game API's picture host: the only outside host the app loads anything from. */
export const PICTURE_HOST = "api-assets.clashroyale.com";
export const PICTURE_ORIGIN = `https://${PICTURE_HOST}`;

const MAX_LENGTH = 300;

/** The address as it may be stored, or null when it isn't one. */
export function pictureAddress(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_LENGTH || !URL.canParse(value)) return null;
  const { origin, username, password, href } = new URL(value);
  return origin === PICTURE_ORIGIN && username === "" && password === "" ? href : null;
}

/** The addresses of a card's own pictures; null where the API gives none. */
export interface CardPictures {
  picture: string | null;
  pictureEvolution: string | null;
  pictureHero: string | null;
}

/** `iconUrls` in the card list, and whether anything in it had to be left out. */
export function cardPictures(iconUrls: unknown): CardPictures & { rejected: boolean } {
  const given = (typeof iconUrls === "object" ? iconUrls : null) as Record<string, unknown> | null;
  let rejected = given === null && iconUrls !== undefined && iconUrls !== null;
  const read = (key: string): string | null => {
    const value = given?.[key];
    if (value === undefined || value === null) return null;
    const address = pictureAddress(value);
    if (address === null) rejected = true;
    return address;
  };
  const pictures = {
    picture: read("medium"),
    pictureEvolution: read("evolutionMedium"),
    pictureHero: read("heroMedium"),
  };
  return { ...pictures, rejected };
}

export type PictureSlot = "evolution" | "hero" | null;

/** The picture for the slot a card is in, or the standard one when it has none (FR-004). */
export const pictureFor = (pictures: CardPictures, slot: PictureSlot): string | null =>
  (slot === "evolution"
    ? pictures.pictureEvolution
    : slot === "hero"
      ? pictures.pictureHero
      : null) ?? pictures.picture;
