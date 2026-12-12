-- Real-time bell: publish the notifications table so clients get live INSERTs.
-- RLS (notifications_select: recipient_id = auth.uid()) still gates delivery,
-- so each signed-in user only receives their own notifications over the socket.
alter publication supabase_realtime add table notifications;
