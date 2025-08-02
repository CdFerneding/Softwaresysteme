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
  
Correct routing has been setup with an api/check path, that is able to verify the JWT of a user (necessary for home path / canvas). The checkk is done by comparing the secret token the JWT was generated with with the one the server stored in .env (handled with npm: jsonwebtoken). Added a .env file to store environment variables (specifically: the JWT Secret used by the server).  
A register route/page was setup, with wich users can register into a sqlite3 database (npm: better-sqlite3), and storing hashed passwords. After a user registered he is redirected to /login.  
On logging into the app, the server generates a JWT using the users EMail. The JWT is send back to the user ("Set-Cookie") with "http-only" set, making it only visible to http-requests.  
  
Added script "npm run dev" watching for changes in the project and automatically restarting. In a productive environment ".env" should be listed in .gitignore, as it includes the JWT SECRET String. However, as it is necessary to run the app, while easily providing it to the examiner, it will be kept in git.  
  
The drawer.js is dynamically imported, when the home path is loaded with a valid JWT.  
The site is only reloaded, when the server needs to take action (e.g. post requests). This is during: login, register, logout. This is expected and within the limitations of SPWA.  
  
### Task 2: UserIDs und Display Names -  
Currently the user db entry already as an id column as a primary key, which is therefore already unique an could be used. However, since this id is autoincremented it could give an idea on how many users are registered, giving insights into the database, therefore making the applikation less secure. Two new columns for this task for a randomized UserID and a display name.  
  
Created route /profile to display the new profile.html (spwa), get /api/profile (display the users current settings), post /profile (updating user data through server).  
  
### Task 3: Canvas -  
  
### Task 4: User Rights System -  
  
### Task 5: Multi User Application -  
  
