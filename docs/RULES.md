# The group's rules (as implemented in `calc()`)

**Seats and members.** A new group starts empty; members are added on the Members tab. A member
with several seats is shown as `Name 1`, `Name 2`, and so on. A member with one seat is just `Name`.
Everything is calculated per seat, then added up per member.

**Seed.** MK 150,000 per seat, paid in January only.

**Monthly share.** MK 40,000 per seat, every month, January to December.

**Loans.** Interest is a flat 20% of the amount borrowed, charged once. A loan of 500,000 means
600,000 to pay back. A different rate can be typed on any single loan.

**Due date.** A loan must be paid in full within 2 months. Due month = month issued + 2
(setting `dueMonths`). A January loan is due in March. The member may pay part in the first month
and the rest in the second, or all of it in the second.

**Repayments.** A repayment goes to the member's **oldest open loan first**.

**Late penalty.** If anything is still owing at the end of the due month, 30% (setting `pen`) of
the balance left is added, once per loan. The penalty is income for the group, like interest.
The Late tick box can add 30% by hand, but is ignored in a month where the automatic penalty was
already charged. The automatic penalty can be switched off (`autoPen`).

**Bank charges.** Typed per month and paid by one member (chosen on the Admin tab) from their own
money, so they are not taken off the running balance. At year-end the total is added to that
member's take-home and the same total is taken equally from every seat.

**Year-end take-home (per seat).** Seed + shares paid (up to MK 40,000 a month) + an equal part of
all income. Income = loan interest + late penalties + extra interest paid + share amounts paid above
the standard share. Per member: seats x the per-seat amount. Take-home assumes every loan is paid;
the report also shows what each member still owes and the net if nothing more is paid.

## Worked example

Mary borrows 500,000 in January.

| | Amount |
|---|---|
| Loan with 20% interest | 600,000 |
| Repaid in January | 100,000 |
| Repaid in February | 200,000 |
| Still owing at the end of March (due month) | 300,000 |
| 30% penalty added | 90,000 |
| Final balance | 390,000 |

This exact case is checked by `tests/smoke.py`.
