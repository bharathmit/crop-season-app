-- 0006_crop_soil_yield_reason.sql — crop page additions (owner, 2026-12-13):
--   1. Soil test report (basic fields, editable on the crop)
--   2. Harvest: expected yield (kg) vs actual yield (kg); net yield no longer used
--   3. Why this crop was chosen (free text, e.g. "market has a high price")
-- Old columns gross_yield_qtl / moisture_loss_pct / net_yield_qtl are kept (not shown)
-- so nothing is lost; existing gross yield is copied into actual yield.

alter table public.crops
  add column expected_yield_kg  numeric(12,2) check (expected_yield_kg >= 0),
  add column actual_yield_kg    numeric(12,2) check (actual_yield_kg >= 0),
  add column crop_reason        text,
  add column soil_test_date     date,
  add column soil_lab           text,
  add column soil_ph            numeric(4,2) check (soil_ph between 0 and 14),
  add column soil_ec            numeric(6,2) check (soil_ec >= 0),     -- dS/m
  add column soil_oc_pct        numeric(5,2) check (soil_oc_pct between 0 and 100),
  add column soil_n             numeric(8,2) check (soil_n >= 0),      -- kg/ha
  add column soil_p             numeric(8,2) check (soil_p >= 0),      -- kg/ha
  add column soil_k             numeric(8,2) check (soil_k >= 0),      -- kg/ha
  add column soil_notes         text;

update public.crops set actual_yield_kg = gross_yield_qtl * 100
where gross_yield_qtl is not null and actual_yield_kg is null;

-- Crop P&L: yield figures now from actual yield in kg.
drop view public.v_crop_profit;
create view public.v_crop_profit with (security_invoker = true) as
with sums as (
  select t.crop_id,
         coalesce(sum(t.net_amount) filter (where t.entry_type = 'income'),  0) as revenue,
         coalesce(sum(t.net_amount) filter (where t.entry_type = 'expense'), 0) as expense,
         sum(t.amount)   filter (where cat.name = 'Produce Sales' and lower(t.unit) = 'quintal') as produce_amount,
         sum(t.quantity) filter (where cat.name = 'Produce Sales' and lower(t.unit) = 'quintal') as produce_qtl
  from public.transactions t
  join public.items i        on i.id = t.item_id
  join public.categories cat on cat.id = i.category_id
  where t.scope = 'crop'
  group by t.crop_id
)
select c.id as crop_id, c.farm_id, c.crop_name, c.variety, c.season, c.season_year,
       c.area_acres, c.expected_yield_kg, c.actual_yield_kg,
       coalesce(s.revenue, 0)                                  as revenue,
       coalesce(s.expense, 0)                                  as expense,
       coalesce(s.revenue, 0) - coalesce(s.expense, 0)         as profit,
       round(coalesce(s.revenue, 0) / c.area_acres, 2)         as revenue_per_acre,
       round(coalesce(s.expense, 0) / c.area_acres, 2)         as expense_per_acre,
       round((coalesce(s.revenue, 0) - coalesce(s.expense, 0)) / c.area_acres, 2) as profit_per_acre,
       round(100 * (coalesce(s.revenue, 0) - coalesce(s.expense, 0)) / nullif(s.expense, 0), 1) as roi_pct,
       round(coalesce(s.revenue, 0) / nullif(s.expense, 0), 2) as cost_benefit_ratio,
       round((coalesce(s.revenue, 0) - coalesce(s.expense, 0)) / nullif(c.actual_yield_kg, 0), 2) as profit_per_kg,
       round(s.produce_amount / nullif(s.produce_qtl, 0), 2)   as produce_price_per_qtl,
       round(100 * (coalesce(s.expense, 0) / c.area_acres)
             / nullif(s.produce_amount / nullif(s.produce_qtl, 0), 0), 2) as breakeven_yield_kg_per_acre,
       round(coalesce(s.expense, 0) / nullif(c.actual_yield_kg, 0), 2)    as breakeven_price_per_kg
from public.crops c
left join sums s on s.crop_id = c.id;
