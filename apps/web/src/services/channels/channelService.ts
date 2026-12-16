import { trpcMutation, trpcQuery } from "@/lib/api/trpc";
import type { ChannelTestResult, CreateChannelInput, CreatedChannel, NotificationChannel, UpdateChannelInput } from "@/types/channel";

/** The `channel.*` router: the account's notification channels. */
export const ChannelService = {
	list(): Promise<NotificationChannel[]> {
		return trpcQuery<NotificationChannel[]>("channel", "list");
	},
	create(input: CreateChannelInput): Promise<CreatedChannel> {
		return trpcMutation<CreatedChannel>("channel", "create", input);
	},
	update(input: UpdateChannelInput): Promise<{ success: boolean }> {
		return trpcMutation<{ success: boolean }>("channel", "update", input);
	},
	remove(channelId: string): Promise<{ success: boolean }> {
		return trpcMutation<{ success: boolean }>("channel", "remove", { channelId });
	},
	test(channelId: string): Promise<ChannelTestResult> {
		return trpcMutation<ChannelTestResult>("channel", "test", { channelId });
	},
};
