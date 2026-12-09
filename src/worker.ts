import { createScheduledHandler, EmDashRoom, EmDashRoomSite, EmDashWorker, PluginBridge } from "@emdash-cms/cloudflare/worker";

// EmDash 1.6 entry: a class extending EmDashWorker (the legacy object default export publishes
// content but cannot purge Workers Cache for SCHEDULED publishes). Co-editing classes are exported
// as the docs require; they stay inactive until `coEditing` and the Durable Object binding are set.
export { EmDashRoom, EmDashRoomSite, PluginBridge };

export default class Worker extends EmDashWorker {
	// General maintenance every 5 minutes (not every minute): ~288 invocations/day instead of 1,440.
	// Scheduled publishing therefore goes live within 5 minutes. Keep in sync with wrangler.jsonc "triggers".
	override async scheduled(controller: ScheduledController): Promise<void> {
		await createScheduledHandler({ generalCron: "*/5 * * * *", invalidateViaDefaultEntrypoint: true })(controller, this.env as never, this.ctx as never);
	}
}
