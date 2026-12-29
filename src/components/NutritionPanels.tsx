import type { RecipeContractV1 } from "../contracts/recipe.v1";
import type { UkCatalogItem } from "../data/cofidUkCatalog";
import type { UkSupermarketId } from "../lib/costing/uk-supermarkets";
import { type PersonAverage, suggestFibreBoost } from "../lib/nutrition/mealNutrition";
import { calculateHouseholdRecipeBreakdown } from "../lib/nutrition/splitPanMath";

type Plate = Pick<PersonAverage, "proteinGrams" | "fibreGrams" | "saturatesGrams" | "saltGrams">;

const ROWS = [
  ["Fibre", "fibreGrams"],
  ["Saturated fat", "saturatesGrams"],
  ["Salt", "saltGrams"],
  ["Protein", "proteinGrams"],
] as const;

function PlateTable({ plates }: { plates: ReadonlyArray<{ name: string; plate: Plate }> }) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left">
          <th className="font-normal ks-muted py-1">Per portion</th>
          {plates.map(({ name }) => (
            <th key={name} className="font-bold text-right">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([label, field]) => (
          <tr key={field} className="border-t border-[var(--ks-border)]">
            <th className="font-normal text-left py-1">{label}</th>
            {plates.map(({ name, plate }) => (
              <td key={name} className="font-mono font-bold text-right">
                {plate[field].toFixed(field === "proteinGrams" ? 0 : 1)}g
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface RecipeNutritionProps {
  recipe: RecipeContractV1;
  portions: number;
  catalog: Readonly<Record<string, UkCatalogItem>>;
  supermarket: UkSupermarketId;
}

export function RecipeNutrition({ recipe, portions, catalog, supermarket }: RecipeNutritionProps) {
  const { primaryPerPortion, partnerVeganPerPortion } = calculateHouseholdRecipeBreakdown(
    recipe,
    catalog,
    portions,
    supermarket,
  );
  const plates = partnerVeganPerPortion
    ? [
        { name: "👤 Andrei", plate: primaryPerPortion },
        { name: "🌱 Partner", plate: partnerVeganPerPortion },
      ]
    : [
        {
          name: recipe.dinersMode === "partner_vegan" ? "🌱 Partner" : "👤 Andrei",
          plate: primaryPerPortion,
        },
      ];
  const suggestion = suggestFibreBoost(
    recipe,
    partnerVeganPerPortion ? [primaryPerPortion, partnerVeganPerPortion] : [primaryPerPortion],
    portions,
    catalog,
  );
  return (
    <div className="ks-subcard p-3 space-y-1.5 text-xs">
      <PlateTable plates={plates} />
      {suggestion && <p>💡 {suggestion}</p>}
    </div>
  );
}

interface NutritionSummaryProps {
  andrei: PersonAverage | null;
  partner: PersonAverage | null;
  periodLabel: string;
}

export function NutritionSummary({ andrei, partner, periodLabel }: NutritionSummaryProps) {
  const plates = [
    ...(andrei ? [{ name: "👤 Andrei", plate: andrei }] : []),
    ...(partner ? [{ name: "🌱 Partner", plate: partner }] : []),
  ];
  return (
    <div className="ks-card p-4 space-y-2.5 text-xs">
      <div className="font-bold uppercase tracking-wider">Average meal, {periodLabel}</div>
      {plates.length > 0 ? (
        <PlateTable plates={plates} />
      ) : (
        <p className="ks-muted">Log a cooked meal to see its nutrition here.</p>
      )}
      <p className="ks-muted">
        For reference, the NHS daily guide for adults is 30g of fibre, no more than 6g of salt, and no more
        than 30g (men) or 20g (women) of saturated fat. The app only sees meals logged here, without salt
        added at the table, so it can't judge a whole day.
      </p>
      <p className="ks-muted">
        Vegan diets need a planned source of some nutrients this app doesn't track, such as vitamin B12 and
        iodine. See the{" "}
        <a
          href="https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/the-vegan-diet/"
          target="_blank"
          rel="noreferrer"
          className="underline font-semibold"
        >
          NHS vegan diet page
        </a>
        .
      </p>
    </div>
  );
}
