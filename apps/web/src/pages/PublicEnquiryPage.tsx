import React, { useState } from 'react';
import { CheckCircle2, Send, TreePine } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';

export function PublicEnquiryPage() {
  const [form, setForm] = useState({
    contact_name: '',
    contact_phone: '',
    timber_requirement: '',
    required_volume_cft: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/public/enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          required_volume_cft: form.required_volume_cft
            ? Number(form.required_volume_cft)
            : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message ?? 'Failed to submit enquiry');
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
        <BrandLogo className="mb-5" />

        {submitted ? (
          <div className="space-y-3 py-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-moss" />
            <h1 className="text-xl font-semibold text-charcoal">Enquiry Received!</h1>
            <p className="text-xs text-stoneMuted">
              Thank you, {form.contact_name}. Our sales team at Hindustan Saw Mill will contact you
              shortly on {form.contact_phone}.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setForm({
                  contact_name: '',
                  contact_phone: '',
                  timber_requirement: '',
                  required_volume_cft: '',
                  notes: '',
                });
              }}
              className="mt-2 rounded-lg bg-walnut px-4 py-2 text-xs font-medium text-white"
            >
              Submit Another Enquiry
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-charcoal">
              <TreePine className="h-5 w-5 text-walnut" />
              <h1 className="text-lg font-semibold">Timber Enquiry Form</h1>
            </div>
            <p className="mt-1 text-xs text-stoneMuted">
              Share your timber requirements and our Mysuru sales desk will reach out with a quote.
            </p>

            {error && (
              <div className="mt-3 rounded-lg border border-crimson/40 bg-crimson/10 p-2.5 text-xs text-crimson">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal">Your Name *</label>
                <input
                  type="text"
                  required
                  value={form.contact_name}
                  onChange={(e) => setForm((f) => ({ ...f, contact_name: e.target.value }))}
                  placeholder="Full name"
                  className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-2 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal">
                  WhatsApp / Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={form.contact_phone}
                  onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-2 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal">
                  Wood Species &amp; Sizes Needed *
                </label>
                <input
                  type="text"
                  required
                  value={form.timber_requirement}
                  onChange={(e) => setForm((f) => ({ ...f, timber_requirement: e.target.value }))}
                  placeholder="e.g. Nilambur Teak 6x4, Honne Planks"
                  className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-2 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal">
                  Approx. Volume (CFT)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.required_volume_cft}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, required_volume_cft: e.target.value }))
                  }
                  placeholder="e.g. 50"
                  className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-2 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-charcoal">
                  Delivery Date / Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Required date, site location, cutting notes..."
                  className="w-full rounded-lg border border-[var(--color-border)] bg-ivory/60 px-3 py-2 text-sm text-charcoal focus:border-walnut focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-walnut px-4 py-2.5 text-sm font-medium text-white hover:bg-walnut/90 disabled:opacity-60"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Submitting...' : 'Submit Enquiry'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
