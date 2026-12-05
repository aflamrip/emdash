import * as React from "react";

export const inputClass = "w-full rounded-md border border-kumo-line bg-kumo-base p-2";

export function Notice({ kind, children }: { kind: "error" | "info" | "warn"; children: React.ReactNode }) {
	const tone = kind === "error" ? "border-kumo-danger text-kumo-danger" : "border-kumo-line";
	return (
		<p role={kind === "error" ? "alert" : "status"} className={`rounded-lg border p-3 text-sm ${tone}`}>
			{children}
		</p>
	);
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<label className="block space-y-1">
			<span className="block text-sm font-medium">{label}</span>
			{children}
		</label>
	);
}

export const statusLabel = (s: unknown) => (s === "published" ? "منشور" : s === "draft" ? "مسودة" : String(s ?? ""));
