# Help videos: scripts

Short how-tos for Vanta Studio's Help page, 30–60 seconds each, in Matthew's voice.

## How to record one

1. Sign in to Vanta Studio as **Vanta Demo Studio** in Chrome, at a window about 1440 × 900. Close other tabs. Use the demo studio's test artists and @test.vanta.invalid clients, never a real client's details.
2. QuickTime Player → File → New Screen Recording → Options → choose your microphone. Record just the browser window.
3. Read the script as you do what it says. Pause a beat before each click. A take doesn't need to be perfect: say the line again and trim it later.
4. Add it to Studio:

   ```sh
   scripts/import-help-video.sh walkins ~/Desktop/walkins.mov 2.5 58
   ```

   That is `<id> <recording> [start seconds] [end seconds]`. It trims, evens out the volume, makes the poster and adds the video to the Help page. Videos without a recording show as "Coming soon".

Each script has the id to import it with. **[Brackets]** are what to do on screen. About 140 words is a minute.

---

## setup: Set up your studio in 10 minutes

[Help → Setup page] Welcome to Vanta Studio. Let's get you ready to take bookings.

[Point at Ready to take bookings] This box tells you what's stopping clients from booking you right now. Each line has a button that fixes it.

[Start guided setup] Guided setup takes you through it one step at a time. Tell us if you're moving from another system, and we'll start with importing your clients.

[Hours step, set Tuesday to Saturday] Set the days you're open. Clients can only book inside these hours.

[Artists step] Your artists join with this studio code in the Vanta app. You'll see them appear here as they join.

[Last step, Open as a client] Finally, open your booking link as a client. That's exactly what they'll see.

## invite-artists: Bring your artists in with your studio code

[Artists page → Invite artists] Every studio has a code, like this one.

[Point at the code] Your artists open the Vanta app, tap Edit profile, then Join with a studio code, and type it in. They're connected straight away. No approval needed.

[Copy message] Copy message gives you a text you can send them, with the steps and a link to get the app.

[Email an invite] Or put in their email and we'll send the invite for you.

[Back on the Artists page] Once they've joined, they set their own working hours, rates and appointment types in the app, and their bookings show on your schedule.

## import: Import your clients from Acuity, Jotform or a spreadsheet

[Help → Import data] Moving from another system? Bring your clients with you.

[Upload CSV] First, export your client list from Acuity, Jotform, Square, Fresha, or wherever it lives now, as a CSV file. Then upload it here.

[Match columns] Vanta matches the columns for you: name, email, phone, date of birth. Check they're right.

[Review] Before anything is saved, you see every client, and anyone who's already in Vanta is matched, not added twice.

[Import] Import, and they're in your client list, ready for their next booking.

## requests: Confirm a booking request or offer times

[Schedule, Needs action → Pending requests] New booking requests land in Needs action.

[Open a request] Open one to see what they want: the idea, the placement, their reference photos, and the times they can do.

[Confirm] If one of their times works, confirm it. They get an email straight away, with their consent form and deposit if you take one.

[Offer times] If none of them work, Offer times lets you send a few that do. They pick one, and it's booked.

[Decline] And if it's not for you, decline it with a short reason. They'll be told kindly.

## new-appointment: Add an appointment yourself

[Schedule → plus button] Booked over the phone or in the shop? Add it yourself.

[Choose an artist and time] Pick the artist and the time. You can also tap an empty slot on the schedule to start there.

[Client] Search for the client, or add a new one with their name and email.

[Appointment type] Choose the appointment type, and the length and price fill in.

[Save] Save, and the client gets their confirmation and consent form by email. It's on the schedule straight away.

## walkins: Walk-ins, from the QR code to finished

[Settings → Booking → Walk-ins] For walk-ins, print the QR code from Settings, Booking, Walk-ins, and put it at the front desk.

[Show the form on a phone] Clients scan it, pick their artist, and fill in their details and consent form on their own phone.

[Schedule] They show up on today's schedule straight away. A walk-in's length isn't known yet, so it grows with the clock until the artist finishes. A piercer's walk-in is always an hour.

[Needs action → Finish up → Mark as Complete] When they're done, open it from Finish up in Needs action and press Mark as Complete. Record how long it took, the price and the split, and you're done.

## consent: Build your consent form and check it's signed

[Settings → Consent form] Your consent form is built here.

[Start from the template, edit a question] Start from the template and change what you need. Hold and drag to move questions around.

[Expected answers] Mark the answers you're expecting, like no to blood thinners. If a client answers differently, we'll flag it for you.

[Open a booking → Consent] Clients sign before they come in. Open any booking to see the signed form, and anything that was flagged.

## reschedule: Reschedules and cancellations

[Settings → Policies] First, your policy. Set how much notice clients need to give to move or cancel, and whether they get their deposit back.

[Needs action → Reply to → New time requested] When a client asks to move, it shows in Needs action, with their message.

[Open it] Move booking picks the new time. Offer times sends them a few options. Can't move it tells them it stays as booked.

[Cancel booking] If the studio cancels, the client gets their whole deposit back, automatically. Vanta tells them by email.

## deposits: Take deposits with Stripe

[Settings → Payments → Connect Stripe] To take deposits by card, connect Stripe. It takes a few minutes, and the money goes straight to your account.

[Appointment types → deposit] Set a deposit on each appointment type.

[Show a client paying on the booking link] When a client books, they pay the deposit to lock in their time.

[Open a booking → Deposit] You'll see it on the booking, paid. If you cancel, it goes back to them automatically.

## complete: Mark as Complete and record payments

[Open a finished booking → Mark as Complete] When a session's done, press Mark as Complete.

[Type and length] Check the appointment type and how long it took.

[Balance and splits] Enter what the client paid on the day and how: card, cash, Afterpay. The split between the studio and the artist works itself out.

[Photo] Add a photo of the finished piece.

[Save] Save. It's in your financials, and it counts towards that artist's payout.

## payouts: Pay your artists

[Financial → Payouts] Payouts shows what you owe each artist.

[Open a locked artist] A payout stays locked until every one of that artist's finished sessions has its payment recorded. That way, nobody gets paid for money the studio hasn't seen.

[Record the missing payments] Record the ones listed here and it unlocks.

[Record payout] Then record the payout once you've paid them, and it's kept in their history.
