"use client";

// Fees, limits and rules (public): drawn from GET /api/v1/fees, the same numbers every
// quote and checkout uses, so this page cannot drift from what is charged.

import { useApi } from "@/frontend/lib/hooks";
import { humanize, tk } from "@/frontend/lib/format";
import { PageHeader, Panel, TableWrap } from "@/frontend/components/ui/layout";
import { Badge, RuleName } from "@/frontend/components/ui/badge";
import { ErrorNotice } from "@/frontend/components/ui/notice";
import { Loading } from "@/frontend/components/ui/loading";

type Rule = { name: string; action: string; applies_to: string[]; condition: string };
type Fees = {
  products: {
    wallet: {
      name: string;
      fees: { type: string; label: string; fee: string; paid_by: string }[];
      limits: { daily_send: { full: number; basic: number }; monthly_send: { all: number } };
      rules: Rule[];
      quote: { valid_for_seconds: number; wrong_pins_before_cancel: number };
    };
    merchant: { name: string; fees: { type: string; label: string; fee: string; paid_by: string }[]; settlement: { moves: string; who: string }; rules: string };
    shop_and_bazar: {
      name: string;
      delivery: Record<string, number | string>;
      cod_fee: { value: number; paid_by: string; applies_to: string };
      bazar_commission: { percent: number; of: string; paid_by: string };
      payment: string;
      rules: Rule[];
    };
  };
};

const TH = "border-b border-line bg-[#fafbfd] px-3 py-2.5 text-left text-[12.5px] font-semibold whitespace-nowrap text-ink-3";
const TD = "border-b border-line-soft px-3 py-2.5 align-top";

export function FeesView() {
  const { data, error, loading } = useApi<Fees>("/api/v1/fees");

  return (
    <div>
      <PageHeader kicker="Hatbazar · test money" title="Fees, limits and rules" lead="Read live from the server: the same numbers every quote and checkout uses. Every fee is shown again before you confirm." />
      <ErrorNotice error={error} />
      {loading && !data && <Loading label="Reading the fee sheet" />}
      {data && (
        <div className="grid gap-8">
          <section className="grid gap-4">
            <h2 className="text-3xl font-bold">{data.products.wallet.name} wallet</h2>
            <TableWrap>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Payment</th>
                    <th className={TH}>Fee</th>
                    <th className={TH}>Paid by</th>
                  </tr>
                </thead>
                <tbody>
                  {data.products.wallet.fees.map((f) => (
                    <tr key={f.type}>
                      <td className={TD}>{f.label}</td>
                      <td className={`${TD} font-semibold`}>{f.fee}</td>
                      <td className={TD}>{humanize(f.paid_by)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <div className="grid gap-3 sm:grid-cols-3">
              <Panel>
                <p className="text-sm text-ink-3">Send limit a day</p>
                <p className="stretch-narrow mt-1 text-3xl font-bold">{tk(data.products.wallet.limits.daily_send.full)}</p>
                <p className="text-[13px] text-ink-3">Basic tier: {tk(data.products.wallet.limits.daily_send.basic)}</p>
              </Panel>
              <Panel>
                <p className="text-sm text-ink-3">Send limit a month</p>
                <p className="stretch-narrow mt-1 text-3xl font-bold">{tk(data.products.wallet.limits.monthly_send.all)}</p>
                <p className="text-[13px] text-ink-3">Every tier</p>
              </Panel>
              <Panel>
                <p className="text-sm text-ink-3">A quote lasts</p>
                <p className="stretch-narrow mt-1 text-3xl font-bold">{Math.round(data.products.wallet.quote.valid_for_seconds / 60)} minutes</p>
                <p className="text-[13px] text-ink-3">{data.products.wallet.quote.wrong_pins_before_cancel} wrong PINs cancel it</p>
              </Panel>
            </div>
            <RulesTable rules={data.products.wallet.rules} />
          </section>

          <section className="grid gap-4">
            <h2 className="text-3xl font-bold">{data.products.merchant.name}</h2>
            <TableWrap>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={TH}>What</th>
                    <th className={TH}>Fee</th>
                    <th className={TH}>Paid by</th>
                  </tr>
                </thead>
                <tbody>
                  {data.products.merchant.fees.map((f) => (
                    <tr key={f.type}>
                      <td className={TD}>{f.label}</td>
                      <td className={`${TD} font-semibold`}>{f.fee}</td>
                      <td className={TD}>{humanize(f.paid_by)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <p className="text-sm text-ink-2">
              Settlement: {data.products.merchant.settlement.who}. {data.products.merchant.rules}
            </p>
          </section>

          <section className="grid gap-4">
            <h2 className="text-3xl font-bold">{data.products.shop_and_bazar.name}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Panel>
                <p className="text-sm text-ink-3">Delivery</p>
                <ul className="mt-1 text-[15px]">
                  {Object.entries(data.products.shop_and_bazar.delivery)
                    .filter(([, v]) => typeof v === "number")
                    .map(([city, v]) => (
                      <li key={city}>
                        {humanize(city)}: <b>{tk(v as number)}</b>
                      </li>
                    ))}
                </ul>
              </Panel>
              <Panel>
                <p className="text-sm text-ink-3">Cash on delivery</p>
                <p className="stretch-narrow mt-1 text-3xl font-bold">{tk(data.products.shop_and_bazar.cod_fee.value)}</p>
                <p className="text-[13px] text-ink-3">Paid by the {data.products.shop_and_bazar.cod_fee.paid_by}</p>
              </Panel>
              <Panel>
                <p className="text-sm text-ink-3">Bazar commission</p>
                <p className="stretch-narrow mt-1 text-3xl font-bold">{data.products.shop_and_bazar.bazar_commission.percent}%</p>
                <p className="text-[13px] text-ink-3">
                  Of {data.products.shop_and_bazar.bazar_commission.of}, paid by the {data.products.shop_and_bazar.bazar_commission.paid_by}
                </p>
              </Panel>
            </div>
            <p className="text-sm text-ink-2">{data.products.shop_and_bazar.payment}</p>
            <RulesTable rules={data.products.shop_and_bazar.rules} />
          </section>
        </div>
      )}
    </div>
  );
}

function RulesTable({ rules }: { rules: Rule[] }) {
  return (
    <TableWrap>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={TH}>Rule</th>
            <th className={TH}>Action</th>
            <th className={TH}>Applies to</th>
            <th className={TH}>When</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.name}>
              <td className={TD}>
                <RuleName>{r.name}</RuleName>
              </td>
              <td className={TD}>
                <Badge tone={r.action === "hold" ? "hold" : "no"}>{r.action === "hold" ? "Hold" : "Refuse"}</Badge>
              </td>
              <td className={TD}>{r.applies_to.map(humanize).join(", ")}</td>
              <td className={TD}>{r.condition}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}
