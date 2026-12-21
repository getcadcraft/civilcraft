---
title: Report a problem from the app
summary: Send a report from the app's About dialog with a picture of the window or the drawing, marked up with arrows, boxes and text.
section: trouble
order: 56
keywords: report a problem, about, bug, screenshot, capture, picture, annotate, arrow, box, circle, pen, text, crop, paste, steps, history, excerpt, support, feedback
---

When something goes wrong, the quickest way to be understood is to show it. The About dialog has a form that sends your report to us and can carry a picture of the window or the drawing, marked up so we can see what you mean.

## Open the form

1. Open the {{ui:Help}} menu and choose {{ui:About}}. (In the Studio app it is under the app's own name.)
2. The dialog lists the app, the edition (Studio or web), the version and, for the last start, how long it took to be ready. {{ui:Copy the start-up log}} and {{ui:Save the start-up log}} give you the steps of that start and their times. They hold no file names and no account details.
3. Below that, {{ui:Report a problem}} is the form. Your name and email are filled in when you are signed in. We use the email only to reply.

Type what you did, what you expected and what happened instead in {{ui:What happened?}}. The app, edition and version are added to the report for you.

## Add a picture

Under {{ui:Add a picture}} choose one of:

- {{ui:Capture this window}}. The browser asks to share this tab. The dialog hides for the shot and comes back with the picture. If your browser cannot capture, the dialog says so and you can use one of the next two.
- {{ui:Capture the drawing}}. It takes the drawing area only, with the buttons and panels around it left out.
- {{ui:Choose a picture}}, or drop a picture on the dialog, or paste one with {{key:Mod+V}}. PNG, JPEG, WebP and GIF are accepted. A picture wider or taller than 4096 pixels is scaled down.

The picture opens in a small editor. Pick a tool and drag on the picture:

- {{ui:Arrow}}, {{ui:Box}}, {{ui:Circle}} and {{ui:Pen}} draw over it. There are four colors.
- {{ui:Text}} writes a label: click where it goes, type, and press {{key:Enter}}.
- {{ui:Crop}}: drag over the part to keep.
- {{ui:Undo}} takes back the last mark, {{ui:Clear the drawing}} removes all marks, and {{ui:Remove the picture}} starts again.

:::note
The picture is sent with your report and kept for 14 days, then deleted. Look at it before you send: it shows whatever was on the screen.
:::

## Steps and a model excerpt

When the assistant has been used in this window, the form also offers two tick boxes:

- {{ui:Add the steps I took before it happened (from this window's history)}} adds a list of what you did. {{ui:See the steps}} shows it first.
- {{ui:Also attach a model excerpt}} adds counts of what the model holds (elements, layers, units) and how much is selected. It has no names, emails or folders and never the file itself. {{ui:See the excerpt}} shows it first.

The report carries one file. In released builds, with a picture the excerpt box is off and says so; remove the picture to send the excerpt instead. The lab build packs them together in one zip.

## Say what kind of report it is, and attach the log or the file (in the lab build)

In the lab build, a row above {{ui:What happened?}} asks whether this is {{ui:A problem}} (chosen to start with), {{ui:An idea}} or {{ui:A question}}. The choice is written as the first line of the report ("Kind: An idea"), so we can sort it.

Two more boxes sit below the others. Both start off:

- {{ui:Attach the activity log}} adds what the page noted since it opened: errors with the file name and line (no folders), the Problems list and, when that box is ticked, your steps. Email addresses, keys, folder paths, what you typed into a drawing and the contents of your file are taken out or never collected. {{ui:See what is sent}} shows the exact text, built when you open it.
- {{ui:Attach a copy of the open file}} adds the whole file as Save would write it now, under its own name. Its name and size show beside the box. The box is grayed, with the reason, when no file is open or the app cannot make a copy yet. A file larger than the limit is not sent; the dialog says its size and the limit, and the rest of the report still goes.

Nothing is read or sent until you choose {{ui:Send report}}. When more than one thing goes (picture, log, copy, excerpt), they travel in one zip file named for the app and the date. Only our staff see it, and it is deleted after 14 days. With only a picture, the report is the picture as before.

## Send it

Choose {{ui:Send report}}. A report that carries a picture, the steps or the excerpt goes to the Submit a problem page, and the dialog gives you a link, {{ui:Your report}}, where you can follow it. If the app cannot reach the website, the dialog shows the support page address instead.

## Common mistakes

- **Capture this window does nothing.** Your browser has no screen capture for a page, or you canceled the share. Use {{ui:Capture the drawing}} or paste a screenshot.
- **The picture shows my private drawing.** Remove it, or crop to the part that matters, before you send.
