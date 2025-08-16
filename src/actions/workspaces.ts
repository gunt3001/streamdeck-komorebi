import { action, DialAction, DialRotateEvent, DidReceiveSettingsEvent, SingletonAction, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";
import { DataBroadcastManager, DataSubscriber } from "../data-subscriber";
import { Notification } from "../komorebi-notifications";
import { spawn } from "child_process";

class WorkspacesActionInstance implements DataSubscriber {
	private workspacesSettings?: WorkspacesSettings;

	constructor(public evAction: DialAction<WorkspacesSettings>) {
		evAction.getSettings().then((s) => {
			this.workspacesSettings = s;
		})
	}
	
	setSettings(settings: WorkspacesSettings): void {
		this.workspacesSettings = settings;
	}

	onData(data: Notification): void {
		if (this.workspacesSettings && data.state) {
			if (data.state.is_paused) {
				this.evAction.setFeedback({ "value": "||" });
				return;
			}

			let activeMonitorIndex = data.state.monitors.focused;
			if (this.workspacesSettings.staticMonitorIndex != null && this.workspacesSettings.staticMonitorIndex >= data.state.monitors.elements.length) {
				this.evAction.setFeedback({ "value": "--" });
				return;
			} else if (this.workspacesSettings.staticMonitorIndex != null) {
				activeMonitorIndex = this.workspacesSettings.staticMonitorIndex;
			}

			const workspaces = data.state.monitors.elements[activeMonitorIndex].workspaces;
			const activeWorkspaceIndex = workspaces.focused;
			for (let i = 0; i < 8; i++) {
				const labelKey = `workspace0${i + 1}`;

				let targetOpacity = 0.4;

				// Hide label if workspace index is beyond Komorebi's workspace count
				// Or if there are no windows present on that workspace
				if (workspaces.elements.length <= i ||
					(workspaces.elements[i].containers.elements.length === 0 &&
					workspaces.elements[i].floating_windows.elements.length === 0 &&
					workspaces.elements[i].maximized_window === null &&
					workspaces.elements[i].monocle_container === null)
				) {
					targetOpacity = 0;
				}
				
				if (activeWorkspaceIndex == i) {
					targetOpacity = 1;
				}

				this.evAction.setFeedback({
					[labelKey]: {
						opacity: targetOpacity as any // TS is expecting Opacity type, which are just number type of 0.1 increments.
					}
				});

			}
		}
	}

	onDisconnect(): void {
		this.evAction.setFeedback({ "value": "Komorebi disconnected" });
	}
}

@action({ UUID: "com.kdeenanauth.komorebi.workspaces" })
export class Workspaces extends SingletonAction<WorkspacesSettings> {
	private actionInstanceToBroadcastManager: Map<string, WorkspacesActionInstance>;

	constructor(private broadcastManager: DataBroadcastManager) {
		super();
		this.actionInstanceToBroadcastManager = new Map<string, WorkspacesActionInstance>();
	}

	override onWillDisappear(ev: WillDisappearEvent<WorkspacesSettings>): Promise<void> | void {
		const manager = this.actionInstanceToBroadcastManager.get(ev.action.id);

		if (manager) {
			this.broadcastManager.unsubscribe(manager);
			this.actionInstanceToBroadcastManager.delete(ev.action.id);
		}
	}

	override onWillAppear(ev: WillAppearEvent<WorkspacesSettings>): void | Promise<void> {
		if (!ev.action.isDial) return;
		const manager = this.actionInstanceToBroadcastManager.get(ev.action.id) ??
			(this.actionInstanceToBroadcastManager.set(ev.action.id, new WorkspacesActionInstance(ev.action as DialAction<WorkspacesSettings>)).get(ev.action.id)!);

		this.broadcastManager.subscribe(manager);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<WorkspacesSettings>): Promise<void> | void {
		this.actionInstanceToBroadcastManager.forEach((v) => {
			if (v.evAction.id == ev.action.id) {
				v.setSettings(ev.payload.settings);
			}
		});
	}

	override onDialRotate(ev: DialRotateEvent<WorkspacesSettings>): Promise<void> | void {
		// Cycle workspace via dial rotation
		// Stream Deck will combine bursts of ticks (i.e. when user rotate the dial really fast) into one callback
		// We ignore that and only trigger workspace cycle once
		spawn('komorebic', ['cycle-workspace', ev.payload.ticks > 0 ? 'next' : 'previous']);
	}
}

/**
 * Settings for {@link Workspaces}.
 */
type WorkspacesSettings = {
	staticMonitorIndex?: number;
};