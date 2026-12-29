import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Plus, Users, X } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface Employee {
  id: string;
  branch_id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  department: string;
  designation: string;
  joining_date: string;
  employment_type: string;
  base_pay_amount: number;
  is_active: boolean;
}

interface PayrollRecord {
  id: string;
  pay_period_start: string;
  pay_period_end: string;
  base_earned: number;
  overtime_pay: number;
  net_payable: number;
  approval_status: string;
  employees: { employee_code: string; full_name: string; employment_type: string } | null;
}

export function HrPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'employees' | 'attendance' | 'payroll'>('employees');
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [openAddEmp, setOpenAddEmp] = useState(false);

  const [empForm, setEmpForm] = useState({
    branch_id: '',
    employee_code: '',
    full_name: '',
    phone: '',
    department: 'Production',
    designation: 'Sawmill Operator',
    joining_date: new Date().toISOString().slice(0, 10),
    employment_type: 'monthly_salary',
    base_pay_amount: 22000,
  });

  const employeesQuery = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiFetch<{ data: Employee[] }>('/hr/employees'),
  });

  const attendanceQuery = useQuery({
    queryKey: ['attendance', attendanceDate],
    queryFn: () =>
      apiFetch<{ data: Array<{ employee_id: string; status: string; overtime_hours: number }> }>(
        `/hr/attendance?date=${attendanceDate}`
      ),
    enabled: tab === 'attendance',
  });

  const payrollQuery = useQuery({
    queryKey: ['payroll'],
    queryFn: () => apiFetch<{ data: PayrollRecord[] }>('/hr/payroll'),
    enabled: tab === 'payroll',
    retry: false,
  });

  const createEmpMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/hr/employees', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      setOpenAddEmp(false);
    },
  });

  const markAttendanceMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/hr/attendance', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance', attendanceDate] });
    },
  });

  const employees = employeesQuery.data?.data ?? [];
  const attendanceMap = new Map(
    (attendanceQuery.data?.data ?? []).map((a) => [a.employee_id, a])
  );
  const payroll = payrollQuery.data?.data ?? [];

  const handleAddEmp = (e: React.FormEvent) => {
    e.preventDefault();
    createEmpMutation.mutate(empForm);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Employees, Attendance & Payroll
          </h1>
          <p className="text-sm text-stoneMuted">
            Staff profiles, daily attendance tracking, and role-restricted payroll records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
            <button
              onClick={() => setTab('employees')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'employees' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Employees ({employees.length})
            </button>
            <button
              onClick={() => setTab('attendance')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'attendance' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Attendance
            </button>
            <button
              onClick={() => setTab('payroll')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'payroll' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Payroll
            </button>
          </div>

          <button
            onClick={() => setOpenAddEmp(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Employee
          </button>
        </div>
      </div>

      {tab === 'employees' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name & Contact</th>
                <th className="px-4 py-3">Department & Role</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Base Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 font-semibold text-walnut">{emp.employee_code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-charcoal">{emp.full_name}</div>
                    <div className="text-[11px] text-stoneMuted">{emp.phone ?? '—'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{emp.department}</div>
                    <div className="text-[11px] text-stoneMuted">{emp.designation}</div>
                  </td>
                  <td className="px-4 py-3 capitalize">{emp.employment_type.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatINR(emp.base_pay_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <CalendarCheck className="h-4 w-4 text-walnut" />
            <input
              type="date"
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="rounded border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs"
            />
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Quick Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {employees.map((emp) => {
                  const rec = attendanceMap.get(emp.id);
                  return (
                    <tr key={emp.id} className="hover:bg-ivory/40">
                      <td className="px-4 py-3 font-medium text-charcoal">
                        {emp.full_name} ({emp.employee_code})
                      </td>
                      <td className="px-4 py-3 text-stoneMuted">{emp.department}</td>
                      <td className="px-4 py-3 capitalize font-medium">
                        {rec?.status?.replace('_', ' ') ?? 'Not marked'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          {(['present', 'half_day', 'absent', 'leave'] as const).map((st) => (
                            <button
                              key={st}
                              onClick={() =>
                                markAttendanceMutation.mutate({
                                  branch_id: emp.branch_id,
                                  employee_id: emp.id,
                                  attendance_date: attendanceDate,
                                  status: st,
                                  overtime_hours: 0,
                                })
                              }
                              className={`rounded border px-2 py-1 text-[10px] capitalize ${
                                rec?.status === st
                                  ? 'border-walnut bg-walnut text-white'
                                  : 'border-[var(--color-border)] bg-surface hover:bg-ivory'
                              }`}
                            >
                              {st.replace('_', ' ')}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          {payrollQuery.isError ? (
            <div className="p-8 text-center text-xs text-stoneMuted">
              Payroll records are restricted to authorized HR & Finance roles.
            </div>
          ) : payroll.length === 0 ? (
            <div className="p-8 text-center text-xs text-stoneMuted">
              No payroll records generated yet.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {payroll.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">{p.employees?.full_name ?? '—'}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {p.pay_period_start} → {p.pay_period_end}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatINR(p.net_payable)}
                    </td>
                    <td className="px-4 py-3 capitalize">{p.approval_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {openAddEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-charcoal">
                <Users className="h-4 w-4 text-walnut" />
                Add Employee
              </h2>
              <button onClick={() => setOpenAddEmp(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddEmp} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Employee Code</label>
                  <input
                    required
                    value={empForm.employee_code}
                    onChange={(e) => setEmpForm({ ...empForm, employee_code: e.target.value })}
                    placeholder="EMP-003"
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Phone</label>
                  <input
                    value={empForm.phone}
                    onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Full Name</label>
                <input
                  required
                  value={empForm.full_name}
                  onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Department</label>
                  <input
                    required
                    value={empForm.department}
                    onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Base Pay (₹)</label>
                  <input
                    type="number"
                    required
                    value={empForm.base_pay_amount}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, base_pay_amount: Number(e.target.value) })
                    }
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenAddEmp(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createEmpMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Save Employee
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
