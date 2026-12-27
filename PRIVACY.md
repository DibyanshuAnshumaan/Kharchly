# Your data in Kharchly

*Last changed 28 December 2026. The app shows the same text under Settings, How your data is handled.*

## On your phone

Everything you enter is kept on your phone. Kharchly has no accounts, ads, trackers or analytics.

Files you export, such as a backup or an Excel sheet, aren't encrypted. Keep them somewhere private.

## Receipts and payment screenshots

Pictures you add stay on your phone. They are never sent anywhere, and are left out of Cloud Backup and exported files.

Kharchly keeps a smaller copy, without the place and time a photo carries inside. The original in your photos isn't touched. A picture leaves your phone only when you share it yourself.

On Android you can share a screenshot to Kharchly from another app. It goes straight to Kharchly on your phone, and is saved only if you save the expense.

## Reminders to friends, and trips

Remind writes a message for you. It opens in the app you choose, such as WhatsApp, and is sent only when you send it there. From then on, that app's own rules apply.

Exchange rates are the ones you type. Kharchly doesn't look them up, so nobody learns where you travel.

The Emergency Fund is a note of what you put aside. Kharchly isn't connected to any bank and can't move money.

## Cloud Backup, if you turn it on

Your data is encrypted on your phone, with a key made from your recovery code. Only the encrypted copy is sent. The code and the key never leave your phone unless you copy the code yourself.

Nobody else can read a backup, including the maker of Kharchly and Cloudflare, the company whose servers store it. That also means nobody can help if you lose the code.

The code that does all this is public in this repository, so anyone can check it: [src/lib/cloud.ts](src/lib/cloud.ts) for the encryption and [server/worker.ts](server/worker.ts) for the server.

## What the server can see

A random-looking name for your backups, when each one was made, and its size. It isn't told your name, email or phone number.

Your internet address reaches Cloudflare, as it does with any website. To stop misuse, the server keeps a scrambled mark of that address for up to two days. The mark isn't linked to your backups.

## How long it's kept

Your last five backups are kept. Backups that haven't been added to for two years are deleted.

Delete My Cloud Backups, on the Cloud Backup page, removes them all at once. Encrypted traces can stay in Cloudflare's own safety copies for up to 30 days.

## Loading the app

The app comes from GitHub Pages. GitHub sees your internet address when Kharchly is installed or checks for an update, but never your expenses.

## Questions

Kharchly is made by Dibyanshu Anshumaan. Ask anything by [opening an issue](https://github.com/DibyanshuAnshumaan/Kharchly/issues). Issues are public, so never post your recovery code or your expenses there.
