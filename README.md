# Escape Room

A two-player cooperative escape room set in three real rooms of my university (ISI).

## The story

While you and your friend were studying in the classroom, the security guard forgot to
check all the classes and locked you both in. Your mission is to escape as quick as you
can to not get in trouble!

## How it works

- One player creates a game and shares the 4-letter code. The other player joins with it.
- Each player sees different things: some objects can only be examined by Player 1,
  others only by Player 2. You have to talk to each other and combine your clues.
- There are three rooms: **The Classroom**, **Mini-Amphi** and **IEEE Local**.
  Solve the puzzles to open the door and move on to the next room.
- A timer runs across all three rooms, so be quick.

## Run it

You need [Node.js](https://nodejs.org) installed.

    npm install
    node server.js

Then open http://localhost:3000 in two browser tabs (or on two devices on the same network).

## Built with

Node.js, Express and Socket.IO on the server, plain HTML, CSS and JavaScript in the browser.

## Project structure

    server.js        game logic and multiplayer
    rooms/           one JSON file per room (objects, puzzles, solutions)
    public/          the page, styles, script and images

To add a room, create `rooms/room4.json`, add its pictures to `public/images`, and the game
loads it automatically after room 3.