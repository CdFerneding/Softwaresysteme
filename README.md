# B1-confer

## Task 5:
### Install and Build
Repo:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```
Branch: Task5  
  
Setup:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
cd b1-confer
git checkout Task5
npm start # builds ts files, executes build.js and server.js
```  
Usage:  
http://localhost:4200/ 

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3

### Task 1: JSON-Webtokens - /home, /login, /register -  
This task is concentrating on all setting up the project structure with SPWA and a build process including typescript-compilation. This got a little complicated, because the tsconfig JSON file had to be seperated in a client- and server version, as both have different expectations. The problems arised from the server.ts and build.ts (see includes in tsconfig.server.json) using CommonJS. This is not compatible with the client-side scripts which are using ES modules (See static/html: ```<script type="module">```).  
It is possible to set up an inheritance with tsconfig files using "extends".  
  
The paths from the task have been setupp. Now only the logic from the login/register is left (i.e. a database saving the user credentials).  

### Task 2: UserIDs und Display Names -  
  
### Task 3: Canvas -  
  
### Task 4: User Rights System -  
  
### Task 5: Multi User Application -  
  
