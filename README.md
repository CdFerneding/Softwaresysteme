# B1-confer

## Abgabe:
## Blatt 1:
### Install and Build
Repo:
- git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
Branch: main
Ports: 80, 4200, 8080

Abhängigkeiten:
- npm install express
- npm install fs-extra
- npm install axios
For versions see package-lock.json

docker-compose:
Docker compose was implemented only in task 3, but all files from previous tasks are also in the solution of task 3, meaning docker-compose can be used on the same commit to check the state of tasks one and two:
Usage:
- git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
- cd b1-confer
- sudo docker-compose up –build //starting project
- sudo docker-compose down //stop project

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 

Npm:
Otherwise clone the repo and build the project using npm:
- npm install
- npm run build
- npm run start

Hint: Task 1-3 use the same commit, because package.json was lost in previous commits which is why npm is not working.

### Aufgabe 1: 7b49a8e0f9026992516a0e9a5dcac96f7d9319ba
Service is running on port 80, 4200 and 8080

### Aufgabe 2: 7b49a8e0f9026992516a0e9a5dcac96f7d9319ba
Manual solution through build.js script, which is triggerd by “npm run build”. 
Docker compose is implemented at this stage as well. 

### Aufgabe 3: 7b49a8e0f9026992516a0e9a5dcac96f7d9319ba
Implemented docker-compose
- git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git //repo is internal, because public was not accessible; authentication needed

### Aufgabe 4: a5bb2cd45c13bb4361d3dc961cb946bfd35d9f2c

For testing access to app.js (or other static files in “client”) use: 
app.js: “http://localhost:80/<hash>/static/js/app.js”
index.json (task 4): /<hash>/index.json for “hallo.json”. 
index.js and hallo.js (task 3): /<hash>/static/js/views/index.js
