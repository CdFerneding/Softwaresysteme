FROM node:16

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

#RUN npm run build

EXPOSE 4200

CMD ["npm", "run", "start"]