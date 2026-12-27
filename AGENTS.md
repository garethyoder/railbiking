# Working on this project

For coding agents, and for anyone else who changes the code. [README.md](README.md) explains what the map does and how
to use it. [REQUIREMENTS.md](REQUIREMENTS.md) says what it has to do.

## Keep REQUIREMENTS.md up to date

`REQUIREMENTS.md` is the living list of what the owner wants. Whenever a message adds, changes or drops a
requirement, update it in the same turn as the work, without being asked:

- **New:** add a row to the section it fits, with the next free number and today's date. Start a section if none fits.
  Write what is wanted, not how it is built. If it is only an idea or a question, ask before you list it.
- **Changed:** edit the row and keep its number. Say in *Changes* what it was before.
- **Dropped:** set the status to *Dropped* and give the reason. Never delete a row or use its number again.
- **Status:** *Built* only once the tests pass. *Check on a phone* if GPS, compass, battery or installing is
  part of it, until the owner says that it worked on a real one.
- **Choices you made yourself** go under *Decided while building*, not in the tables.
- Change *Last updated*, and add a line to *Changes*.

End your reply with the numbers that you added or changed. The repository is public: no names, addresses, positions
or other personal details in the document.

## Every update gets a version

With every change that people can notice, in the same turn:

1. Raise the version in `settings.js` by major.minor.patch. `CHANGELOG.md` says what each part means.
2. Put the same version and today's date at the top of `CHANGELOG.md`, with what changed, in words for riders.

`npm test` fails if the two numbers differ.

## Keep the other documents true

Change the README in the same turn if people use something differently now, and this file if the work itself changes.

## On this computer first

Nothing goes to AWS, not even to a test site, until the owner says that it is ready. Pushing to GitHub and opening pull
requests also wait for the owner.

The repository is public, and so is the email address in a commit. Use the GitHub no-reply address of earlier commits.
