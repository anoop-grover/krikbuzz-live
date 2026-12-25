# Walkthrough

## Five-minute demo

1. Open `/match/demo` on a laptop and a phone. Both change on the same ball.
2. Turn on flight mode on the phone, wait for a few balls, and turn it off. The missed balls appear
   in order. Reload while offline: the scorecard still opens.
3. Sign up, predict the next over, and watch the points arrive when it ends.
4. Send a chat message from one device to the other. Send something abusive: it is refused. Send six
   quickly: the sixth is refused.
5. Ask "Who is the top scorer?", then "Who will win the World Cup?". The second gets an honest no.

## How does a reconnecting fan get the missed balls?

Every ball has a number, `seq`, that goes up by one. The browser remembers the last one it has, and
reconnects with `/ws?matchId=demo&since=<seq>`.

The hard part is the moment between replay and live. "Read the database, then subscribe" loses a
ball bowled in between; "subscribe, then read" can send one twice or out of order. So each connection
keeps a cursor, the last `seq` it sent:

1. Subscribe to live balls first, but only note their numbers.
2. Read stored balls after the cursor, send them, and move the cursor.
3. Repeat until the cursor reaches the newest number noted. That check and the switch to live run in
   one step, so nothing can happen between them.

After that, a live ball is sent only if it is exactly the next number. A gap means a message was
lost, for example in Redis, and sends the connection back to step 2.

_Code: `apps/api/src/websocket/match-connection.ts`. Test: 80 clients join while balls are being
bowled. Breaking the handover on purpose makes it fail._

## How do you stop the AI from inventing statistics?

By never letting it write one.

- **Ask the Match.** The AI may only turn a question into one of 21 known kinds, such as
  `top_scorer`. It is not shown the score. Code then calculates the answer from stored balls and
  fills in a fixed sentence. A question that fits no kind is refused. Simple questions do not reach
  the AI at all.
- **Commentary.** The AI gets one ball's facts and nothing else. Its sentence is then checked: every
  number, name, wicket and extra must match the ball, and words for things a scorecard does not know,
  such as "cover drive" or "145 kmph", are refused. A line that fails is replaced by a sentence built
  from the data.
- **Highlights.** Three facts are calculated first. The AI may only reword them, and each rewording
  must keep to the numbers and names of its fact.

Instructions hidden in a question or a chat message gain nothing, because the answer can only be one
of the allowed values.

_Code: `apps/api/src/modules/ai`. Test: answers are compared with a separate count in SQL._

## What breaks first at 100,000 fans?

Measured: one server carried 2,000 viewers with a worst delay of 46 ms, on 12% of one core. Beyond
that is reasoning, not measurement. In the order we expect:

1. **Sending.** Each viewer gets about 1.5 KB per ball, so 100,000 viewers need about 60 MB a second.
   One process cannot hold them. Run more servers, which Redis already allows, and send only what
   changed in the score.
2. **Everyone reconnecting at once**, after a deployment or an outage. Each reconnect reads the
   database, and there are 10 connections per server. Browsers already spread out their retries; next
   comes a cache of the latest balls in each server's memory.
3. **The end of an over.** All predictions for it are scored in the transaction that stores the ball,
   and the leaderboard is added up from scratch. With 100,000 predictions, the next ball would wait.
   Score in the background, and keep running totals.
4. **Chat.** One message goes to everyone, so 100 messages a second become 10 million deliveries.
   Split fans into rooms and send messages in groups.

[SCALING.md](SCALING.md) has the numbers.

## Other likely questions

**How can nobody predict an over that has started?** Saving a prediction takes a shared lock on the
match row; storing a ball takes an exclusive one. So the check "has this over started?" and the save
happen with no ball in between. A unique index stops a second prediction.

**Why is the score sent whole, and not worked out in the browser?** So there is one place where runs
are added up. A browser that missed something cannot drift.

**What if two servers both bowl?** Only the holder of a lease does. If it dies, another takes over; in
our test that took 6.8 seconds. Even if two did bowl, the lock on the match row would keep the
numbers and the score right.

**Why is a role not in the token?** An admin who loses the role loses it on the next request, not
when the token runs out.

**What if the AI is slow, down or out of quota?** The ball is already sent. Commentary becomes a plain
sentence, chat falls back to a word list, and Ask still understands plainly worded questions.
