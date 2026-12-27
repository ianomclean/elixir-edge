// Average elixir (specs/004-deck-doctor FR-002, FR-010). Pure.

/** The mean of the known costs, or null with none. A card with no cost is left out. */
export function averageElixir(costs: readonly (number | null)[]): number | null {
  const known = costs.filter((cost) => cost !== null);
  if (known.length === 0) return null;
  return known.reduce((sum, cost) => sum + cost, 0) / known.length;
}
