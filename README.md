# B1-confer

## Abgabe:
## Blatt 4:
### Install and Build
Repo:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git
```
Branch: Task4  
  
Setup:  
```
git clone https://gitlab.informatik.hs-augsburg.de/confer/b1-confer.git 
cd b1-confer
git checkout Task4
npm install 
# npx tsc --init # (if trouble with tsconfig.json)
npx tsc
```  
Usage:  
Afterwards, simply open the index.html in a web-browser.  

Git:
Use “git checkout <SHA1>” to switch between commits/tasks. 
E.g. git checkout 11b06fed7677302d8c7533170343fe171c0374f3

### Task 1: Event Sourcing - Timeline: 14122eae6d8a1c60c0fe21dfe9dfcb5007c5b0eb (newest SHA1, because I found some Issues.)

Using the timeline is possible by clicking on an Event below the canvas. Logging (and showing them in UI) events when they happen, while not logging when the user goes back in time.  
When logging, I initially stored a reference to the object (/the object itself). If that object would be edited and redrawn by the timeline, I would draw the reference! This may result in the object getting a color from the future. This can be fixed by logging a clone instead of the object reference. Storing a reference led to the problem of future actions not using the correct shape id, leading to an error. Therefore adding the id as a shape parameter for all shapes.
  
Edit: When selecting an already selected shape, "select" should not be printed again in the timeline.  
Edit: Adjusted the visual for the timeline.  
Issue: fill and stroke color operate on the reference of a shape as well.  
&nbsp;&nbsp;&nbsp;&nbsp;**Explanation & Solution:** When moving (or adding) a shape in Task 4.2, it could get a color from the future. Therefore, add `strokeColor` and `fillColor` for the `Shape` interface (and `MoveEvent`) as well.
  
Issue: going back in time could mess up the use of the timeline in the future.  
&nbsp;&nbsp;&nbsp;&nbsp;**Explanation & Solution:** When going back in time and making new changes, those changes would appear at the end of the timeline — which doesn't make sense.  
&nbsp;&nbsp;&nbsp;&nbsp;Either log a `"goBack"` event for when the timeline is used or keep track of the current state and insert the shapes in the correct position in the `CanvasEvents` array.  
&nbsp;&nbsp;&nbsp;&nbsp;**Solution:** Ask Heidi on Monday if this is worth fixing. It does not break timeline functionality — just makes things weird.  
&nbsp;&nbsp;&nbsp;&nbsp;(My opinion: could be an interesting fix, but going back was just a tool for testing, not for actual usage. Therefore, this is not a "bug" the user is concerned with.)

### Task 2: Moving Shapes: 14122eae6d8a1c60c0fe21dfe9dfcb5007c5b0eb
Moving shape functionality is inside the Canvas constructor as event listeners.  
This task (/moving ONE shape) was basically a one-shot by GitHub copilot. Major adjustments needed in order to move mulitple shapes.  
  
Issue: Just selecting a shape will print the events remove and add (in the same location). While this is not technically an issue, this will spam events, when there shouldn't be.  
&nbsp;&nbsp;&nbsp;&nbsp;**Solutions:** Adding a move event. This works similar to the add shape, but was still complicated, as mulitple new parameteres were necessary (string of origin, dest, while handling multiple shapes).  
**Hint for moving multiple shapes:** remember that clicking on a shape to move it is also considered selection. Therefore, if wanting to move multiple shapes, ctrl will always need to be pressed. Though this is bad for the user experience it currently works. I will leave it like this.  

## LLM usage  
Using copilot for structure of the eventtype and explanations of specific behaviour. Otherwise first instance of all fixes.  