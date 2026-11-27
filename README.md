# AI Interview Simulator

An intelligent interview simulation platform combining Large Language Models (LLMs), Natural Language Processing (NLP), Machine Learning, and multimodal analysis to create personalized recruitment interview experiences.

The platform simulates realistic HR and technical interviews, generates contextual questions, evaluates candidate responses, and provides structured performance feedback.

## Key Features

- **CV-Based Interview Personalization:** Extract candidate information from uploaded PDF CVs to personalize interview questions.
- **Multiple Interviewer Personas:** Strict HR Recruiter and Technical CTO.
- **Role-Based Interviews:** Specialized interview scenarios for AI Engineer, DevOps Engineer, and Data Engineer positions.
- **Dynamic Question Generation:** Context-aware interview questions generated using a locally running LLM.
- **Adaptive Follow-Up Questions:** Generate additional questions according to previous candidate responses.
- **Semantic Answer Evaluation:** Evaluate answers using sentence embeddings and semantic similarity rather than relying exclusively on keyword matching.
- **Intent Classification:** Classify candidate responses into predefined intent categories.
- **Voice and Video Analysis:** Explore candidate communication and behavioral signals using audio and video feature analysis.
- **Performance Assessment:** Provide structured evaluation and feedback across multiple assessment criteria.

## AI & Machine Learning Architecture

### 1. Dataset Preparation

The project incorporates several datasets for different AI components:

- `qa_finetune_dataset.jsonl`: Question-answer training data for semantic learning.
- `train.csv` and `test.csv`: Training and testing data.
- `hr_questions.csv`: Structured HR interview question dataset.
- `intents.csv`: Dataset containing seven intent categories.
- `RAVDESS`: Audio dataset used for extracting voice-related features.
- `ConfiDetect`: Dataset used for extracting confidence-related features.

### 2. Sentence Transformer Fine-Tuning

Fine-tuning a pretrained `all-MiniLM-L6-v2` Sentence Transformer model to improve semantic representation and similarity-based answer evaluation.

- Base model: `all-MiniLM-L6-v2`
- Training objective: `CosineSimilarityLoss`
- Training duration: 10 epochs
- Fine-tuned model: `interview-encoder-v7`

The resulting embeddings support semantic comparison between candidate answers and expected answers.

### 3. Intent Classification

Development of an intent classification component using a seven-class intent dataset.

- Dataset preparation and preprocessing.
- Feature extraction.
- Model training and evaluation.
- Trained model artifact: `intent_classifier.pkl`.

### 4. Audio and Video Feature Analysis

Machine learning pipelines for extracting and classifying behavioral signals:

- RAVDESS-based audio feature processing.
- ConfiDetect-based confidence feature processing.
- Random Forest classification pipelines.
- Saved model artifacts: `ravdess_pipeline.pkl` and `confidetect_pipeline.pkl`.

### 5. Local LLM Integration

Integration of Llama 3.2 through Ollama for locally generated interview questions and contextual recruiter interactions.

System instructions define the interviewer's personality, technical role, and interview context.

The LLM is used for question generation and conversational interactions, while dedicated NLP and ML components handle semantic evaluation and classification.

## Technology Stack

| Category | Technologies |
|---|---|
| Programming | Python |
| Backend | FastAPI |
| LLM | Llama 3.2, Ollama |
| NLP | Hugging Face, Sentence Transformers |
| Semantic Learning | all-MiniLM-L6-v2 |
| Machine Learning | Scikit-learn, Random Forest |
| Data Processing | Pandas, NumPy |
| Datasets | RAVDESS, ConfiDetect, Custom QA and Intent Datasets |
| Frontend | HTML, CSS, JavaScript |
| Storage | SQLite |

## Project Objectives

- Apply NLP and machine learning to recruitment processes.
- Explore domain-specific semantic model fine-tuning.
- Develop intelligent, context-aware interview interactions.
- Combine LLM generation with specialized ML evaluation components.
- Build an AI application that operates locally without external AI API dependencies.
