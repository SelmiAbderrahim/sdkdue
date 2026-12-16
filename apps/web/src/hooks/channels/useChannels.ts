/**
 * Query and mutation hooks for the account's notification channels.
 *
 * @module hooks/channels/useChannels
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { engagementKeys } from "@/hooks/engagement/queryKeys";
import { removeCachedRows } from "@/lib/optimistic-cache";
import { ChannelService } from "@/services/channels/channelService";
import type { CreateChannelInput, NotificationChannel, UpdateChannelInput } from "@/types/channel";

export const channelKeys = {
	all: ["channels"] as const,
	lists: () => [...channelKeys.all, "list"] as const,
};

export function useChannels() {
	return useQuery({ queryKey: channelKeys.lists(), queryFn: ChannelService.list });
}

export function useCreateChannel() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateChannelInput) => ChannelService.create(input),
		onSuccess: () => {
			// The setup checklist's reminders step counts a channel.
			void queryClient.invalidateQueries({ queryKey: engagementKeys.setupProgresses() });
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: channelKeys.all }),
	});
}

export function useUpdateChannel() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateChannelInput) => ChannelService.update(input),
		onSettled: () => queryClient.invalidateQueries({ queryKey: channelKeys.all }),
	});
}

export function useRemoveChannel() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (channelId: string) => ChannelService.remove(channelId),
		onMutate: (channelId) => removeCachedRows<NotificationChannel>(queryClient, channelKeys.lists(), (row) => row.channelId === channelId),
		onError: (_error, _channelId, context) => context?.(),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: engagementKeys.setupProgresses() }),
		onSettled: () => queryClient.invalidateQueries({ queryKey: channelKeys.all }),
	});
}

export function useTestChannel() {
	return useMutation({ mutationFn: (channelId: string) => ChannelService.test(channelId) });
}
