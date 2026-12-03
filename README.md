# Pull Request Review Queue

This solves a real issue I faced on a daily basis where I often have multiple pull requests waiting for my review. I started this project to have a way to quickly jump to the next pull request in my queue with minimal clicks.

## Features

A list of all pull requests where you are assigned as reviewer.

![PR Queue](assets/pr-queue.jpg)

A `Next PR` button to quickly jump to the next pull request in your queue after reviewing the current one.

![Next PR](assets/next-pr.jpg)

An `Approve and Next PR` button to approve the current pull request and move directly to the next item. Navigation only happens after GitHub confirms the approval.

## What PRs are included?

- Queue = `is:pr is:open review-requested:@me draft:false` in selected repositories by default
- Change the **Pull request filter** in Options to use any [GitHub search qualifiers](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests), such as `-label:wip` or `author:octocat`. Repository qualifiers are added from your repository settings.
- Order = `updated` ascending (proxy for longest waiting)

## Installation (unpacked)

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → this folder
4. Open **Options**, paste a PAT with **Pull requests: Read and write**, and choose repos. Set the **Queue repository filter** to match part of each repo's `owner/repo` name on every check, or use **Load from GitHub** to select individual repos.
