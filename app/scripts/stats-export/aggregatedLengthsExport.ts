import { Prisma } from '@/prisma/generated/client'
import { geoDataClient } from '@/server/prisma-client.server'
import { levelKeyForAdminLevel } from '@/server/statistics/aggregatedLengthsLevels'

export type AggregatedLengthExportRow = {
  id: string
  name: string | null
  level: string | null
  regionalschluessel: string | null
  parent_id: string | null
  parent_name: string | null
  bundesland_id: string | null
  bundesland_name: string | null
  landkreis_id: string | null
  landkreis_name: string | null
  road_length: unknown
  bikelane_length: unknown
  /** Fork-only columns from processing/steps/afterthoughts/sql/aggregate_lengths_by_road.sql. */
  road_length_by_authority: unknown
  bikelane_length_by_road: unknown
  /**
   * Fork-only, from aggregate_lengths_likely.sql: the km per category that bike paths without a
   * direction tag add when they count in both directions away from roads and outside settlements.
   * Null when that table is missing (older databases) or the region has none.
   */
  bikelane_length_likely: unknown
  /**
   * Fork-only, same table: all km of those paths (one direction, per category), whether they count
   * twice or not. Minus `bikelane_length_likely` = the part inside settlements beside a road.
   */
  bikelane_length_implicit: unknown
}

export { levelKeyForAdminLevel as levelKeyFor }

export function parentIdFor(row: AggregatedLengthExportRow) {
  return row.parent_id ?? ''
}

export async function fetchAggregatedLengthRows() {
  const check = await geoDataClient.$queryRaw<{ present: boolean }[]>`
    SELECT to_regclass('public.aggregated_lengths_likely') IS NOT NULL AS present`
  const present = check[0]?.present ?? false
  const likelyColumn = present ? Prisma.sql`likely.extra` : Prisma.sql`NULL::jsonb`
  const implicitPresent =
    present &&
    (
      await geoDataClient.$queryRaw<{ present: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'aggregated_lengths_likely'
            AND column_name = 'implicit'
        ) AS present`
    )[0]?.present
  const implicitColumn = implicitPresent ? Prisma.sql`likely.implicit` : Prisma.sql`NULL::jsonb`
  const likelyJoin = present
    ? Prisma.sql`LEFT JOIN public.aggregated_lengths_likely likely ON likely.id = a.id`
    : Prisma.empty
  return geoDataClient.$queryRaw<AggregatedLengthExportRow[]>`
    SELECT
      a.id,
      a.name,
      a.level,
      a.regionalschluessel,
      parent.id AS parent_id,
      parent.name AS parent_name,
      bl.id AS bundesland_id,
      bl.name AS bundesland_name,
      lk.id AS landkreis_id,
      lk.name AS landkreis_name,
      a.road_length,
      a.bikelane_length,
      a.road_length_by_authority,
      a.bikelane_length_by_road,
      ${likelyColumn} AS bikelane_length_likely,
      ${implicitColumn} AS bikelane_length_implicit
    FROM public.aggregated_lengths a
    ${likelyJoin}
    LEFT JOIN LATERAL (
      SELECT b.id, b.name
      FROM public.aggregated_lengths b
      WHERE
        (b.level)::int < (a.level)::int
        AND b.geom && a.geom
        AND ST_Contains(b.geom, ST_PointOnSurface(a.geom))
      ORDER BY (b.level)::int DESC, ST_Area(b.geom) ASC NULLS LAST
      LIMIT 1
    ) parent ON TRUE
    LEFT JOIN LATERAL (
      SELECT b.id, b.name
      FROM public.aggregated_lengths b
      WHERE
        b.level = '4'
        AND (a.level)::int > 4
        AND b.geom && a.geom
        AND ST_Contains(b.geom, ST_PointOnSurface(a.geom))
      LIMIT 1
    ) bl ON TRUE
    LEFT JOIN LATERAL (
      SELECT b.id, b.name
      FROM public.aggregated_lengths b
      WHERE
        b.level = '6'
        AND (a.level)::int > 6
        AND b.geom && a.geom
        AND ST_Contains(b.geom, ST_PointOnSurface(a.geom))
      ORDER BY ST_Area(b.geom) ASC NULLS LAST
      LIMIT 1
    ) lk ON TRUE
    ORDER BY (a.level)::int NULLS LAST, a.name NULLS LAST
  `
}
