/** A device list as `Select` options, for every surface that picks devices. */
export interface Device {
	deviceId: string;
	label: string;
}

/**
 * What the system's default is right now, by name: Chromium lists it as a
 * device of its own, "Default - Jabra Link 380", the first word in the
 * browser's language. '' where the browser does not say.
 */
export function systemDefault(list: Device[]): string {
	const label = list.find((d) => d.deviceId === 'default')?.label ?? '';
	const at = label.indexOf(' - ');
	return at < 0 ? '' : label.slice(at + 3);
}

/**
 * One list of device options (#477): both the Sound panel and
 * /settings/equipment render them, and a second copy is how the
 * two drift on what an unnamed device is called.
 *
 * The empty value is "System default" — the browser's own choice, which is
 * also what a device that vanished falls back to. It names the device where the
 * browser does, and `unpicked` renames it when it opens something else (#4161). Devices arrive unnamed until a voice join
 * grants mic access, so an unlabelled one is numbered rather than blank.
 */
export function deviceOptions(
	list: Device[],
	kind: string,
	unpicked?: string,
): { value: string; label: string }[] {
	const system = systemDefault(list);
	return [
		{
			value: '',
			label:
				unpicked ?? (system ? `System default: ${system}` : 'System default'),
		},
		...list
			.filter((d) => d.deviceId && d.deviceId !== 'default')
			.map((d, i) => ({
				value: d.deviceId,
				label: d.label || `${kind} ${i + 1}`,
			})),
	];
}

/**
 * The mics, with the empty option named for what it opens: the computer's own
 * in place of the default while Bluetooth headphones play (#4161).
 */
export const micOptions = (mics: Device[], automatic?: Device | null) =>
	deviceOptions(
		mics,
		'Microphone',
		automatic ? `Automatic: ${automatic.label}` : undefined,
	);
