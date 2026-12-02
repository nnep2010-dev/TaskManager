import Link from "next/link";
import { notFound } from "next/navigation";
import { TaskRow } from "@/components/TaskRow";
import { canEditPerson, canSeePerson, requireUser } from "@/lib/auth";
import { alsoSees, personHistory } from "@/lib/dashboard";
import { formatDate, formatTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const data = await personHistory(id, 30);
  if (!data || !canSeePerson(user, data.person)) notFound();
  const { person, days } = data;
  const isOwnPage = user.employee_id === person.id;
  const others = isOwnPage ? await alsoSees(person.id) : [];
  const canEdit = await canEditPerson(user, person.id);

  return (
    <>
      <div className="breadcrumb">
        {user.access === "proprietor" && <><Link href="/">All departments</Link> / </>}
        {user.access === "staff" ? person.department : <Link href={`/departments/${person.department_id}`}>{person.department}</Link>} /
      </div>
      {!isOwnPage && user.access === "staff" && user.employee_id && (
        <p><Link href={`/people/${user.employee_id}`}>← Back to my tasks</Link></p>
      )}
      {canEdit && user.access !== "proprietor" && (
        <p><Link className="btn" href={`/people/${person.id}/edit`}>Add or edit today's tasks</Link></p>
      )}
      <h1>{person.name}</h1>
      <p className="sub">{person.role}{person.manager ? ` · reports to ${person.manager}` : ""} · last 30 reports</p>
      {others.length > 0 && (
        <p className="sub">
          You can also see:{" "}
          {others.map((o, i) => (
            <span key={o.id}>{i > 0 && ", "}<Link href={`/people/${o.id}`}>{o.name}</Link> ({o.role})</span>
          ))}
        </p>
      )}
      {days.length === 0 && <p className="empty">No reports yet.</p>}
      {days.map((d) => (
        <div key={d.report_date} className="card" style={{ marginBottom: 12 }}>
          <div className="person-head" style={{ marginBottom: 8 }}>
            <b>
              {formatDate(d.report_date)}
              {canEdit && <> · <Link className="edit-link" href={`/people/${person.id}/edit?date=${d.report_date}`}>Edit</Link></>}
            </b>
            {d.submitted_at ? <span className="pill ok">Sent {formatTime(d.submitted_at)}</span> : <span className="pill missing-pill">Not reported</span>}
          </div>
          {d.tasks.length ? (
            <ul className="tasks">
              {d.tasks.map((t) => <TaskRow key={t.seq} task={t} date={d.report_date} />)}
            </ul>
          ) : (
            <p className="empty">No tasks</p>
          )}
        </div>
      ))}
    </>
  );
}
