import type { Metadata } from "next";
import { OpButton, OpForm, type Field } from "@/components/best-fit/op-form";
import { BfPage, DataTable, Panel, Status } from "@/components/best-fit/ui";
import { getPeople, staffOptions } from "@/features/best-fit/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Nearby Service Centre" };

type Centre = { id: string; name: string; address: string; town: string | null; latitude: number | null; longitude: number | null; phone: string | null; whatsapp?: string | null; maps_url?: string | null; email: string | null; working_hours: string | null; sort_order: number; is_active: boolean; service_centre_staff: { user_id: string }[] };
/** Shown once database update 0057 is applied (adds WhatsApp + Google Maps to centres). */
const extraFields: Field[] = [
  { name: "whatsapp", label: "WhatsApp (digits with country code)", placeholder: "919745939660" },
  { name: "maps_url", label: "Google Maps link (https://…)", placeholder: "https://maps.app.goo.gl/…", wide: true },
];
const baseFields: Field[] = [
  { name: "name", label: "Centre name", required: true },
  { name: "town", label: "Town / district" },
  { name: "address", label: "Address", required: true, wide: true },
  { name: "phone", label: "Phone (Call Now)", placeholder: "+91 97459 39660" },
  { name: "email", label: "Email" },
  { name: "working_hours", label: "Working hours", placeholder: "Mon–Sat 9:30 am – 7 pm" },
  { name: "sort_order", label: "Display order", type: "number" },
  { name: "latitude", label: "Latitude", type: "number" },
  { name: "longitude", label: "Longitude", type: "number" },
  { name: "is_active", label: "Active (shown to customers)", type: "bool" },
];

async function Content() {
  const supabase = await createClient();
  const [{ data }, people] = await Promise.all([supabase.from("service_centres").select("*, service_centre_staff(user_id)").order("sort_order"), getPeople()]);
  const rows = (data ?? []) as Centre[];
  const { error: newCols } = await supabase.from("service_centres").select("whatsapp, maps_url").limit(1);
  const fields = newCols ? baseFields : [...baseFields.slice(0, 5), ...extraFields, ...baseFields.slice(5)];
  return (
    <>
      {newCols ? <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">WhatsApp and Google Maps fields appear after database update 0057.</p> : null}
      <Panel title="Official service centre" description="For now BEST FIT has one official centre (BEST FIT Service Centre, at the KING DAY Calicut location). Its name, address, phone, WhatsApp, map and hours show on the BEST FIT website and in booking. Switch “Active” off to hide it. More centres can be added later.">
        <DataTable rows={rows} empty="No service centres yet. Add the first one below." cols={[
          { key: "name", label: "Centre", render: (r) => <><p className="font-semibold">{r.name}</p><p className="text-xs text-muted-foreground">{r.address}</p></> },
          { key: "hours", label: "Hours / contact", render: (r) => <><p>{r.working_hours ?? "—"}</p><p className="text-xs text-muted-foreground">{[r.phone, r.whatsapp && `WhatsApp ${r.whatsapp}`].filter(Boolean).join(" · ")}</p>{r.maps_url ? <a href={r.maps_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-royal">Map</a> : null}</> },
          { key: "staff", label: "Staff", render: (r) => r.service_centre_staff.map((s) => people.find((p) => p.user_id === s.user_id)?.full_name ?? "—").join(", ") || "—" },
          { key: "s", label: "Status", render: (r) => <Status s={r.is_active ? "active" : "inactive"} /> },
          { key: "edit", label: "", render: (r) => (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-royal">Manage</summary>
              <div className="mt-2 flex w-[min(80vw,640px)] flex-col gap-3">
                <OpForm op="centre.update" hidden={{ id: r.id }} initial={r} fields={fields} />
                <p className="text-sm font-semibold text-deep">Centre staff</p>
                <CentreStaff centreId={r.id} people={staffOptions(people)} current={r.service_centre_staff.map((s) => s.user_id)} names={people} />
                <OpButton op="centre.delete" values={{ id: r.id }} label="Delete centre" tone="danger" confirmText="Delete? Centres used by bookings can only be deactivated." />
              </div>
            </details>
          ) },
        ]} />
      </Panel>
      <Panel title="Add another centre (later)" description="Only add one when a second official centre opens. The website lists every active centre.">
        <OpForm op="centre.create" fields={fields} initial={{ is_active: true, sort_order: rows.length + 1 }} resetOnSuccess columns={3} submitLabel="Add centre" />
      </Panel>
    </>
  );
}

function CentreStaff({ centreId, people, current, names }: { centreId: string; people: { value: string; label: string }[]; current: string[]; names: { user_id: string; full_name: string }[] }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {current.map((u) => (
          <span key={u} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-sm">
            {names.find((n) => n.user_id === u)?.full_name ?? "Staff"}
            <OpButton op="centrestaff.delete" values={{ centre_id: centreId, user_id: u }} label="Remove" tone="neutral" />
          </span>
        ))}
      </div>
      <OpForm op="centrestaff.create" hidden={{ centre_id: centreId }} columns={1} submitLabel="Add staff" fields={[{ name: "user_id", label: "Staff member", type: "select", required: true, options: people.filter((p) => !current.includes(p.value)) }]} resetOnSuccess />
    </div>
  );
}

export default function Page() {
  return (
    <BfPage title="Nearby Service Centre" description="The official BEST FIT service centre: address, contact, map and hours shown to customers." module="service" actions={<a href="/best-fit/service-centre" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold text-deep">View on website</a>}>
      <Content />
    </BfPage>
  );
}
