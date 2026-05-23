
FROM node:22-alpine

# Create app directory
WORKDIR /app

# Copy package files first (better layer caching)
COPY package*.json ./

# Install dependencies
RUN npm install --production

# Copy application source
COPY . .


# Start the server
CMD ["node", "server.js"]
