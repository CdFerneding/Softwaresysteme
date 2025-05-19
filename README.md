# B1-confer

## Abgabe:
## Blatt 3:
### Install and Build
Repo:
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```
Branch: Task3

Usage:
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
cd b1-confer
git checkout Task3
```
Afterwards, simply open the index.html in a web-browser. 

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3

### Aufgabe 1: 11b06fed7677302d8c7533170343fe171c0374f3
Selection possible with "Auswahl" and/or the pressing for alt/ctrl for requested functionality (overlapping selection / multiple selection).  
Currently the alt key has a higher priority than the ctrl key. The Selection currently highlights two points of the object, which should be enough. More points could be added if this is found to be insufficient. 

### Aufgabe 2: 22f781f7de92a6b6ba08ea2615cd718ce70b543b
Functionality delete selection. Right-clicking on the canvas while a shape / shapes is/are selected will open a context menu to remove them from the canvas ("Auswahl löschen").  
To cancel the process of removing the selecting the context menu can be closed by clicking outside the menu box. 

### Aufgabe 3: af5401863f3f0a7ec0d76d91440ada49a3908c6a
Implemented Coloring and corresponding options in the context menu (with separator). Color can be changed by selecting a shape and using the radio menu to chnage the fill- or stroke color.  
The initial empty "" is hardcoded currently. The saparator is hardcoded in html and not implemented dynamically (as was the last part of Task2) as that is easier and still provides all required functionality.  
For another Separator, copy pasting works fine. 

### Aufgabe 4: f48e2786eb9e48d89107a40fe2e52545bed73b50
The ordering is being done in the Canvas class through the shapeOrder var, when adding, removing, selecting and drawing shapes. This shouldn't be slower than the old solution as that used an array as well, but didn't orderly delete and add shapes to the list.  
Corresponding functions for the manual ordering, with their respective listener / context menu entry, have been added. 

## ChatGPT usage  
ChatGPT was used in Task1 and Task4 for most of the edits / initial generation, with me debugging.  
In Task2 and Task3 ChatGPT usage was small, as the project was better known. Was used to help with the structure of the contect menu and related event listeners.  
Was used more expanding on some error messages.  